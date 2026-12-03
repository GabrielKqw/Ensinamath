import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const difficulties = [["easy", "Fácil"], ["medium", "Média"], ["hard", "Difícil"]];
const status = (page) => page.getByRole("main").getByRole("status");
const confirm = (page) => page.getByRole("button", { name: "Confirmar resposta", exact: true });
const radios = (page) => page.getByRole("radio");
const details = (page) => page.locator("main details");
const isAction = (request) => request.method() === "POST" && Boolean(request.headers()["next-action"]);

export async function testDailyChallenge({ base, date, figure, publish, withdraw, withoutGradingConnection, nextDay,
  invalidReading, verifyWhiteboard }) {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
    ? pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href
    : "playwright");
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_BROWSER });
  const evidence = await mkdtemp(join(tmpdir(), "ensinamath-frontend-e2e-"));
  const figureLocator = (page) => page.locator(`figure[data-asset-id="${figure.id}"]`);
  const unavailable = "Não há um desafio disponível para hoje.";
  const temporary = "O desafio está temporariamente indisponível. Tente novamente em instantes.";
  let step = "abertura sem publicação";
  let currentPage;
  let privateMarkers = [];
  const assertPublic = async (response) => {
    assert.ok(response.headers()["cache-control"]?.includes("no-store"), "Resposta diária precisa ser no-store.");
    const body = await response.text();
    for (const marker of ["correctAlternativeId", "fixture_internal_marker", "DATABASE_READ_URL", "DATABASE_GRADING_URL",
      "question_editorial.", "postgresql://", ".ingestion/", "objectKey", "provenance_reviewer_ref"]) {
      assert.ok(!body.includes(marker), `Marcador interno encontrado na apresentação: ${marker}`);
    }
    assert.ok(privateMarkers.every((marker) => !body.includes(marker)), "Uma solução apareceu no payload de apresentação.");
    return body;
  };
  const newPage = async (width) => {
    const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width < 500 });
    page.setDefaultTimeout(8_000);
    return page;
  };
  const choose = async (page, item, correct) => {
    const options = radios(page).and(page.locator(`input[name="${item.itemId}"]`));
    await options.first().waitFor();
    for (const radio of await options.all()) {
      if (((await radio.getAttribute("value")) === item.correctId) === correct) {
        await radio.check();
        return radio;
      }
    }
    assert.fail("A alternativa esperada não aparece na questão.");
  };

  try {
    const desktop = await newPage(1440);
    currentPage = desktop;
    await assertPublic(await desktop.goto(base));
    await status(desktop).getByText(unavailable, { exact: true }).waitFor();
    step = "publicação do desafio de teste";
    const items = await publish();
    privateMarkers = items.map(({ marker }) => marker);
    for (const page of [desktop, await newPage(360)]) {
      currentPage = page;
      const width = page.viewportSize().width;
      step = `${width}px, abertura do desafio publicado`;
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.name));
      await assertPublic(await page.goto(base));
      assert.equal(await page.locator("time").getAttribute("datetime"), date);
      const navigation = page.getByRole("navigation", { name: "Dificuldade do desafio" });
      await navigation.getByRole("link").last().waitFor();
      assert.deepEqual(await navigation.getByRole("link").allTextContents(), difficulties.map(([, label]) => label));
      for (const [index, [difficulty, label]] of difficulties.entries()) {
        step = `${width}px, ${label}, apresentação`;
        const item = items[index];
        const link = navigation.getByRole("link", { name: label, exact: true });
        await link.click();
        await page.waitForURL(`**/?difficulty=${difficulty}`);
        await page.waitForFunction((expected) => document.querySelector(`main input[name="${expected}"]`), item.itemId);
        assert.equal(await link.getAttribute("aria-current"), "page");
        const url = `${base}/?difficulty=${difficulty}`;
        await assertPublic(await page.request.get(url));
        const flight = await page.request.get(`${url}&_rsc=frontend-rehearsal`, { headers: { RSC: "1" } });
        assert.match(flight.headers()["content-type"], /text\/x-component/);
        await assertPublic(flight);
        assert.equal(await details(page).count(), 0);
        assert.ok(await confirm(page).isDisabled());
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        if (difficulty === "easy") {
          const image = figureLocator(page).getByRole("img");
          await image.waitFor();
          await image.evaluate((element) => element.decode());
          assert.ok(await image.getAttribute("alt"));
          assert.deepEqual(await image.evaluate((element) => [element.naturalWidth, element.naturalHeight]), [figure.width, figure.height]);
          const src = await image.getAttribute("src");
          assert.match(src, /^data:image\/png;base64,/);
          assert.equal(createHash("sha256").update(Buffer.from(src.split(",")[1], "base64")).digest("hex"), figure.sha256.slice(2));
          assert.ok((await figureLocator(page).locator("figcaption").textContent()).includes(figure.source_label));
          for (const path of [`/content/${figure.id}.png`, `/assets/${figure.id}`, `/api/assets/${figure.id}`,
            `/.ingestion/assets/${figure.id}.png`, `/assets/%2e%2e%2f.ingestion%2fassets%2f${figure.id}.png`]) {
            assert.equal((await page.request.get(base + path)).status(), 404);
          }
        }
        if (difficulty === "medium") assert.ok(await page.getByRole("table").first().isVisible());
        if (difficulty === "hard") assert.ok(await page.locator("article math").count() > 0);
        step = `${width}px, ${label}, correção`;
        const correct = difficulty !== "medium";
        const selected = await choose(page, item, correct);
        const selectedId = await selected.getAttribute("value");
        let attempts = 0;
        const gate = Promise.withResolvers();
        const pauseAction = async (route) => {
          if (isAction(route.request())) {
            attempts++;
            await gate.promise;
          }
          await route.continue();
        };
        await page.route("**/*", pauseAction);
        try {
          const reply = page.waitForResponse((response) => isAction(response.request()));
          await confirm(page).evaluate((button) => { button.click(); button.click(); });
          await status(page).getByText("Corrigindo resposta…", { exact: true }).waitFor();
          assert.ok(await page.getByRole("button", { name: "Enviando…" }).isDisabled());
          gate.resolve();
          const response = await reply;
          assert.ok(response.headers()["cache-control"]?.includes("no-store"));
          assert.deepEqual(JSON.parse(response.request().postData()), [item.itemId, selectedId]);
          const actionBody = await response.text();
          assert.ok(actionBody.includes("correctAlternativeId") && actionBody.includes(item.correctId));
          assert.equal(attempts, 1);
        } finally {
          gate.resolve();
          await page.unroute("**/*", pauseAction);
        }
        await status(page).getByText(correct ? "Você acertou!" : "Você errou.", { exact: true }).waitFor();
        assert.ok(await selected.isDisabled());
        const summary = details(page).locator("summary");
        await summary.press("Enter");
        assert.ok(await details(page).getByText(/Alternativa correta: [A-E]/).isVisible());
        assert.ok((await details(page).textContent()).includes(item.marker), "O trecho esperado da resolução não apareceu.");
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: join(evidence, `${width}-${difficulty}.png`), fullPage: true });
      }
      await page.goBack();
      await navigation.getByRole("link", { name: "Média", exact: true }).and(page.locator('[aria-current="page"]')).waitFor();
      assert.deepEqual(errors, []);
      console.log(`Desafio real no navegador ${width}px: três dificuldades, E101, tabela, fórmula, correção e resolução.`);
      if (page !== desktop) await page.close();
    }

    currentPage = desktop;
    step = "identificadores inválidos";
    await desktop.goto(base);
    await choose(desktop, items[0], true);
    const override = async (argumentsSent, message) => {
      const intercept = async (route) => isAction(route.request())
        ? route.continue({ postData: JSON.stringify(argumentsSent) }) : route.continue();
      await desktop.route("**/*", intercept);
      try {
        await confirm(desktop).click();
        await status(desktop).getByText(message).waitFor();
        assert.equal(await details(desktop).count(), 0);
      } finally {
        await desktop.unroute("**/*", intercept);
      }
    };
    await override(["invalid-item", "A"], /Não foi possível validar/);
    await override([items[0].itemId, "unknown-option"], /não está mais disponível/);
    await desktop.getByRole("button", { name: "Atualizar desafio" }).click();
    await choose(desktop, items[0], false);
    step = "falha de conexão de correção";
    await withoutGradingConnection(async () => {
      await confirm(desktop).click();
      await status(desktop).getByText(/A correção está temporariamente indisponível/).waitFor();
      assert.equal(await details(desktop).count(), 0);
    });
    step = "virada da data oficial";
    const history = await newPage(360);
    await history.goto(`${base}/?difficulty=easy`);
    await history.getByRole("link", { name: "Média", exact: true }).click();
    await history.waitForURL("**/?difficulty=medium");
    const active = await newPage(360);
    await active.clock.install();
    await active.goto(base);
    await active.locator("time").waitFor();
    await choose(active, items[0], true);
    const late = await newPage(360);
    await late.clock.install();
    await late.goto(base);
    await choose(late, items[0], true);
    const graded = Promise.withResolvers();
    const release = Promise.withResolvers();
    await late.route("**/*", async (route) => {
      if (!isAction(route.request())) return route.continue();
      const fetched = route.fetch({ timeout: 8_000 });
      graded.resolve(fetched.then((response) => response.text()));
      const response = await fetched;
      await release.promise;
      await route.fulfill({ response });
    });
    const lateReply = late.waitForResponse((response) => isAction(response.request()));
    await confirm(late).click();
    try {
      assert.match(await graded.promise, /correctAlternativeId/);
      await nextDay(async () => {
        await confirm(desktop).click();
        await status(desktop).getByText(/não está mais disponível/).waitFor();
        const html = await assertPublic(await desktop.request.get(base));
        assert.ok(html.includes(unavailable) && !html.includes(figure.id));
        await desktop.getByRole("button", { name: "Atualizar desafio" }).click();
        await status(desktop).getByText(unavailable, { exact: true }).waitFor();
        await active.clock.fastForward(61_000);
        await status(active).getByText(unavailable, { exact: true }).waitFor();
        await history.goBack();
        await status(history).getByText(unavailable, { exact: true }).waitFor();
        await late.getByRole("link", { name: "Média", exact: true }).click();
        await status(late).getByText(unavailable, { exact: true }).waitFor();
        release.resolve();
        await (await lateReply).finished();
      });
    } finally {
      release.resolve();
    }
    await active.clock.fastForward(61_000);
    await active.locator("time").waitFor();
    assert.equal(await active.locator("input:checked").count(), 0);
    await late.clock.fastForward(61_000);
    await late.locator("time").waitFor();
    await late.getByRole("link", { name: "Fácil", exact: true }).click();
    await late.waitForURL("**/?difficulty=easy");
    await radios(late).first().waitFor();
    assert.equal(await late.locator("input:checked").count(), 0);
    assert.equal(await details(late).count(), 0);
    await late.close();
    await active.close();
    await history.close();
    step = "retorno inválido de leitura";
    await invalidReading(async () => {
      await assertPublic(await desktop.reload());
      await status(desktop).getByText(temporary, { exact: true }).waitFor();
    });
    step = "lousa";
    await verifyWhiteboard(items);
    step = "retirada de questão";
    await desktop.reload();
    await choose(desktop, items[0], true);
    await withdraw();
    await confirm(desktop).click();
    await status(desktop).getByText(/não está mais disponível/).waitFor();
    const withdrawn = await assertPublic(await desktop.request.get(base));
    assert.ok(withdrawn.includes(unavailable) && !withdrawn.includes(figure.id));
    console.log(`Falhas, virada, retirada e respostas públicas verificadas. Capturas privadas em ${evidence}`);
  } catch (error) {
    await currentPage?.screenshot({ path: join(evidence, "failure.png"), fullPage: true }).catch(() => {});
    console.error(`Falha no navegador em ${step}. Capturas parciais em ${evidence}`);
    const origin = error.stack?.split("\n").find((line) => /at .*daily-challenge-e2e\.mjs:\d+/.test(line));
    if (origin) console.error(origin.trim());
    throw error;
  } finally {
    await browser.close();
  }
}
