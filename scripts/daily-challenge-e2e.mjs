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
const metric = (page, label) => page.getByText(label, { exact: true }).locator("..").locator("dd");
const section = (page, name) => page.getByRole("region", { name, exact: true });

async function assertContrast(locator) {
  const ratio = await locator.evaluate((element) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    const layers = [];
    for (let node = element; node; node = node.parentElement) layers.unshift(getComputedStyle(node).backgroundColor);
    const paint = (color) => {
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
    };
    const luminance = () => [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).reduce((sum, channel, index) => {
      const c = channel / 255;
      return sum + [0.2126, 0.7152, 0.0722][index] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    }, 0);
    paint("white");
    layers.forEach(paint);
    const background = luminance();
    paint(getComputedStyle(element).color);
    const foreground = luminance();
    return (Math.max(background, foreground) + 0.05) / (Math.min(background, foreground) + 0.05);
  });
  assert.ok(ratio >= 4.5, `Contraste do texto abaixo de 4,5:1 (${ratio.toFixed(2)}).`);
}

export async function testDailyChallenge({ base, date, figure, publish, withdraw, withoutGradingConnection, nextDay,
  publishFollowing, invalidReading, verifyWhiteboard }) {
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
  const progress = (page, count) => page.getByText(count === 3 ? "Desafio concluído · 3 de 3 questões" :
    `${count} de 3 questões concluídas`, { exact: true }).waitFor();
  const openStats = async (page, width) => {
    if (width < 768) await page.getByRole("button", { name: "Abrir menu" }).click();
    await page.getByRole("link", { name: "Estatísticas", exact: true }).click();
    await page.getByRole("heading", { name: "Estatísticas" }).waitFor();
  };
  const stats = async (page, width, items) => {
    await openStats(page, width);
    const accuracy = section(page, "Precisão geral");
    await accuracy.getByText("66,7%", { exact: true }).waitFor();
    await accuracy.getByText("2 acertos em 3 questões", { exact: true }).waitFor();
    assert.equal(await metric(page, "Sequência atual").innerText(), "1 dia");
    await page.getByRole("link", { name: "Sequência atual de 1 dia. Ver estatísticas" }).waitFor();
    assert.equal(await metric(page, "Desafios perfeitos").textContent(), "0");
    const subjects = section(page, "Assuntos praticados");
    for (const subject of new Set(items.map((item) => item.subject))) {
      const relevant = items.filter((item) => item.subject === subject);
      const correct = relevant.filter((item) => item !== items[1]).length;
      await metric(subjects, subject).getByText(`${correct}/${relevant.length}`, { exact: true }).waitFor();
    }
    const dayRow = section(page, "Histórico").getByRole("row").filter({ hasText: "Concluído" });
    await dayRow.getByText("2 de 3 · 66,7%", { exact: true }).waitFor();
    await section(page, "Tempo médio de resolução").getByText("Nenhuma questão corrigida com tempo registrado.").waitFor();
    await assertContrast(page.getByText("Progresso armazenado neste navegador."));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await page.screenshot({ path: join(evidence, `${width}-statistics.png`), fullPage: true });
  };

  try {
    const desktop = await newPage(1440);
    currentPage = desktop;
    await assertPublic(await desktop.goto(base));
    await status(desktop).getByText(unavailable, { exact: true }).waitFor();
    await desktop.screenshot({ path: join(evidence, "unavailable.png") });
    await openStats(desktop, 1440);
    await desktop.getByRole("link", { name: "Ver desafio diário" }).waitFor();
    await desktop.screenshot({ path: join(evidence, "empty-statistics.png"), fullPage: true });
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
      await progress(page, 0);
      const timer = page.getByRole("group", { name: "Cronômetro da questão" });
      await timer.getByRole("button", { name: "Iniciar cronômetro" }).waitFor();
      await page.keyboard.press("Tab");
      assert.equal(await page.getByRole("link", { name: "Pular para o conteúdo" }).evaluate((link) =>
        link === document.activeElement && link.matches(":focus-visible")), true);
      await page.screenshot({ path: join(evidence, `${width}-open.png`) });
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
        if (difficulty === "medium") {
          const table = page.getByRole("region", { name: "Tabela de dados" }).first();
          await table.getByRole("table").waitFor();
          assert.ok(await table.evaluate((element) => element.scrollWidth === element.clientWidth));
          await table.focus();
          await page.keyboard.press("Tab");
          await page.keyboard.press("Shift+Tab");
          assert.ok(await table.evaluate((element) => element.matches(":focus-visible")));
        }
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
        await progress(page, index + 1);
        const description = await link.getAttribute("aria-describedby");
        assert.equal(await page.locator(`[id="${description}"]`).textContent(), correct ? "Resposta correta" : "Resposta incorreta");
        await assertContrast(page.getByText(correct ? "Alternativa correta" : "Sua resposta incorreta", { exact: true }));
        assert.ok(await selected.isDisabled());
        const summary = details(page).locator("summary");
        await summary.press("Enter");
        assert.ok(await details(page).getByText(/Alternativa correta: [A-E]/).isVisible());
        await details(page).getByText(item.marker, { exact: false }).first().waitFor();
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: join(evidence, `${width}-${difficulty}.png`), fullPage: true });
      }
      await page.goBack();
      await navigation.getByRole("link", { name: "Média", exact: true }).and(page.locator('[aria-current="page"]')).waitFor();
      await assertPublic(await page.reload());
      await progress(page, 3);
      await status(page).getByText("Você errou.", { exact: true }).waitFor();
      await details(page).locator("summary").press("Enter");
      await details(page).getByText(items[1].marker, { exact: false }).first().waitFor();
      await stats(page, width, items);
      if (width === 360) {
        await page.emulateMedia({ colorScheme: "dark" });
        await page.locator("html.dark").waitFor();
        await assertContrast(page.getByText("Seu progresso neste navegador."));
        await page.setViewportSize({ width: 320, height: 850 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
        await page.screenshot({ path: join(evidence, "320-statistics-dark.png"), fullPage: true });
        await page.evaluate(() => {
          const key = Object.keys(localStorage).find((key) => key.startsWith("ensinamath:answer:"));
          const legacy = JSON.parse(localStorage.getItem(key));
          delete legacy.value.subject;
          localStorage.setItem(key, JSON.stringify(legacy));
        });
        await page.reload();
        await section(page, "Assuntos praticados").getByText("Respostas sem assunto registrado: 1.").waitFor();
        await section(page, "Precisão geral").getByText("66,7%", { exact: true }).waitFor();
      }
      assert.deepEqual(errors, []);
      console.log(`Desafio real no navegador ${width}px: três dificuldades, E101, tabela, fórmula, correção e resolução.`);
      if (page !== desktop) await page.close();
    }

    currentPage = desktop;
    step = "cronômetro, concorrência entre abas e recuperação local";
    const progressContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const firstTab = await progressContext.newPage();
    const secondTab = await progressContext.newPage();
    try {
      currentPage = firstTab;
      const controlClock = () => {
        window.timerTestNow = 0;
        Object.defineProperty(performance, "now", { value: () => window.timerTestNow });
      };
      await Promise.all([firstTab.addInitScript(controlClock), secondTab.addInitScript(controlClock)]);
      await secondTab.goto(`${base}/?difficulty=medium`);
      await firstTab.bringToFront();
      await firstTab.goto(base);
      const timer = firstTab.getByRole("group", { name: "Cronômetro da questão" });
      const advanceTimer = (ms, page = firstTab) => page.evaluate((amount) => { window.timerTestNow += amount; }, ms);
      await timer.getByRole("button", { name: "Iniciar cronômetro" }).click();
      await advanceTimer(2_000);
      await timer.getByText("Tempo 0:02").waitFor();
      const visibility = (state, page = firstTab) => page.evaluate((value) => {
        Object.defineProperty(document, "visibilityState", { configurable: true, value });
        document.dispatchEvent(new Event("visibilitychange"));
      }, state);
      await visibility("hidden");
      await advanceTimer(4_000);
      await timer.getByText("Tempo 0:02").waitFor();
      await visibility("visible");
      await advanceTimer(1_000);
      await timer.getByText("Tempo 0:03").waitFor();
      await firstTab.getByRole("link", { name: "Difícil", exact: true }).click();
      await timer.getByRole("button", { name: "Iniciar cronômetro" }).waitFor();
      await advanceTimer(3_000);
      await firstTab.getByRole("link", { name: "Fácil", exact: true }).click();
      await timer.getByText("Tempo 0:03").waitFor();

      await visibility("hidden");
      await secondTab.getByRole("link", { name: "Fácil", exact: true }).click();
      await visibility("visible", secondTab);
      await secondTab.getByText("Tempo 0:03").waitFor();
      await advanceTimer(2_000, secondTab);
      await secondTab.getByText("Tempo 0:05").waitFor();
      await secondTab.getByRole("button", { name: "Pausar cronômetro" }).click();
      await secondTab.getByRole("link", { name: "Média", exact: true }).click();
      await visibility("visible");
      await timer.getByRole("button", { name: "Retomar cronômetro" }).waitFor();
      await timer.getByText("Tempo 0:05").waitFor();
      await firstTab.reload();
      await timer.getByRole("button", { name: "Retomar cronômetro" }).waitFor();
      await timer.getByText("Tempo 0:05").waitFor();
      await timer.getByRole("button", { name: "Retomar cronômetro" }).click();
      await advanceTimer(1_000);
      await timer.getByText("Tempo 0:06").waitFor();

      const rival = await progressContext.newPage();
      const rivalGraded = Promise.withResolvers();
      const allowRival = Promise.withResolvers();
      await rival.goto(`${base}/?difficulty=medium`);
      await choose(rival, items[1], true);
      await rival.route("**/*", async (route) => {
        if (!isAction(route.request())) return route.continue();
        const response = await route.fetch();
        rivalGraded.resolve();
        await allowRival.promise;
        await route.fulfill({ response });
      });
      const rivalFinished = rival.waitForResponse((response) => isAction(response.request()));
      await confirm(rival).click();
      await rivalGraded.promise;
      const mediumTimer = secondTab.getByRole("group", { name: "Cronômetro da questão" });
      await visibility("visible", secondTab);
      await mediumTimer.getByRole("button", { name: "Iniciar cronômetro" }).click();
      await advanceTimer(10_000, secondTab);
      await mediumTimer.getByText("Tempo 0:10").waitFor();
      await mediumTimer.getByRole("button", { name: "Pausar cronômetro" }).click();
      await advanceTimer(5_000, secondTab);
      await Promise.all([choose(firstTab, items[0], true), choose(secondTab, items[1], false)]);
      const allowTimedGrade = Promise.withResolvers();
      const holdGrade = async (route) => {
        if (isAction(route.request())) await allowTimedGrade.promise;
        await route.continue();
      };
      await firstTab.route("**/*", holdGrade);
      const timedReply = firstTab.waitForResponse((response) => isAction(response.request()));
      await Promise.all([confirm(firstTab).click(), confirm(secondTab).click()]);
      try {
        await status(firstTab).getByText("Corrigindo resposta…", { exact: true }).waitFor();
        assert.ok(await timer.getByRole("button", { name: "Pausar cronômetro" }).isDisabled());
        await advanceTimer(12_000);
      } finally {
        allowTimedGrade.resolve();
        await (await timedReply).finished();
        await firstTab.unroute("**/*", holdGrade);
      }
      await Promise.all([progress(firstTab, 2), progress(secondTab, 2)]);
      allowRival.resolve();
      await (await rivalFinished).finished();
      await status(rival).getByText("Você errou.", { exact: true }).waitFor();
      await rival.close();
      await mediumTimer.getByText("Tempo 0:10").waitFor();
      await advanceTimer(5_000);
      await timer.getByText("Tempo 0:06").waitFor();
      assert.equal(await timer.getByRole("button").count(), 0);
      await secondTab.getByRole("link", { name: "Difícil", exact: true }).click();
      await choose(secondTab, items[2], true);
      await confirm(secondTab).click();
      await Promise.all([progress(firstTab, 3), progress(secondTab, 3)]);
      await firstTab.close();
      const reopened = await progressContext.newPage();
      await reopened.goto(base);
      await progress(reopened, 3);
      await reopened.getByText("Tempo 0:06").waitFor();
      await reopened.getByText("Você acertou!", { exact: true }).waitFor();
      const savedCount = await reopened.evaluate(() => Object.keys(localStorage).filter((key) =>
        key.startsWith("ensinamath:answer:")).length);
      assert.equal(savedCount, 3);
      const shape = await reopened.evaluate(() => Object.keys(localStorage).filter((key) =>
        key.startsWith("ensinamath:answer:")).map((key) => {
        const { version, value } = JSON.parse(localStorage.getItem(key));
        return [version, Object.keys(value).sort(), Object.keys(value.subject).sort(), Object.keys(value.result).sort()];
      }));
      for (const record of shape) assert.deepEqual(record, [1,
        ["alternativeId", "challengeId", "date", "difficulty", "elapsedMs", "itemId", "result", "subject"],
        ["id", "label"], ["correct", "correctAlternativeId", "images", "solution"]]);
      const persisted = await reopened.evaluate(() => Object.keys(localStorage).filter((key) =>
        key.startsWith("ensinamath:answer:")).map((key) => {
        const { value } = JSON.parse(localStorage.getItem(key));
        return [value.itemId, { subject: value.subject, elapsedMs: value.elapsedMs, correct: value.result.correct }];
      }));
      const savedAnswers = new Map(persisted);
      for (const [index, { itemId, subject, subjectId }] of items.entries()) {
        assert.deepEqual(savedAnswers.get(itemId), {
          subject: { id: subjectId, label: subject }, elapsedMs: [6000, 10000, null][index], correct: index !== 1,
        });
      }
      await openStats(reopened, 1440);
      await section(reopened, "Precisão geral").getByText("66,7%", { exact: true }).waitFor();
      const time = section(reopened, "Tempo médio de resolução");
      await time.getByText("8 s", { exact: true }).waitFor();
      await time.getByText("2 questões cronometradas", { exact: true }).waitFor();
      assert.equal(await metric(time, "Total").textContent(), "16 s");
      assert.equal(await metric(time, "Fácil").textContent(), "6 s");
      assert.equal(await metric(time, "Média").textContent(), "10 s");
      assert.equal(await metric(time, "Difícil").getByText("Sem medições", { exact: true }).count(), 1);
      assert.deepEqual(await section(reopened, "Desempenho por dificuldade").locator("progress").evaluateAll((bars) =>
        bars.map((bar) => [bar.value, bar.max])), [[1, 1], [0, 1], [1, 1]]);
      await reopened.screenshot({ path: join(evidence, "1440-timed-statistics.png"), fullPage: true });
    } catch (error) {
      await firstTab.screenshot({ path: join(evidence, "timer-failure.png"), fullPage: true }).catch(() => {});
      throw error;
    } finally {
      await progressContext.close();
      currentPage = desktop;
    }

    step = "armazenamento corrompido e bloqueado";
    const blocked = await newPage(360);
    await blocked.addInitScript(() => {
      localStorage.setItem("ensinamath:answer:corrupted", "{");
      localStorage.setItem("ensinamath:answer:future", '{"version":99}');
      Storage.prototype.setItem = () => { throw new DOMException("Indisponível", "QuotaExceededError"); };
    });
    try {
      await blocked.goto(base);
      await progress(blocked, 0);
      await choose(blocked, items[0], true);
      await confirm(blocked).click();
      await progress(blocked, 1);
      await blocked.getByText(/O navegador não conseguiu salvar/).waitFor();
      await blocked.reload();
      await progress(blocked, 0);
    } finally {
      await blocked.close();
    }

    step = "identificadores inválidos";
    await desktop.evaluate(() => localStorage.clear());
    await desktop.goto(base);
    await choose(desktop, items[0], false);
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
    await override([items[0].itemId, items[0].correctId], /A correção está temporariamente indisponível/);
    await override([items[0].itemId, "unknown-option"], /não está mais disponível/);
    await desktop.getByRole("button", { name: "Atualizar desafio" }).click();
    await choose(desktop, items[0], true);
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
        assert.equal(await late.evaluate(() => Object.keys(localStorage).filter((key) =>
          key.startsWith("ensinamath:answer:")).length), 0);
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
    step = "troca para outro desafio real";
    await late.getByRole("button", { name: "Iniciar cronômetro" }).click();
    await late.getByRole("button", { name: "Abrir rascunho" }).click();
    await late.getByRole("button", { name: "Vermelho" }).click();
    await late.getByRole("button", { name: "Voltar à questão" }).click();
    assert.equal(await late.evaluate(() => Object.keys(localStorage).filter((key) =>
      key.startsWith("ensinamath:draft:")).length), 1);
    await choose(late, items[0], true);
    await confirm(late).click();
    await progress(late, 1);
    const following = await publishFollowing();
    await nextDay(async () => {
      await late.clock.fastForward(61_000);
      await late.locator(`time[datetime="${following.date}"]`).waitFor();
      await progress(late, 0);
      assert.ok(await confirm(late).isDisabled());
      assert.equal(await late.locator("input:checked").count(), 0);
      assert.equal(await details(late).count(), 0);
      await late.waitForFunction(() => !Object.keys(localStorage).some((key) =>
        key.startsWith("ensinamath:timer:") || key.startsWith("ensinamath:draft:")));
      assert.equal(await late.evaluate(() => Object.keys(localStorage).filter((key) =>
        key.startsWith("ensinamath:answer:")).length), 1);
      for (const [index, [, label]] of difficulties.entries()) {
        await late.getByRole("link", { name: label, exact: true }).click();
        await choose(late, following.items[index], true);
        await confirm(late).click();
        await progress(late, index + 1);
      }
      await openStats(late, 360);
      assert.equal(await metric(late, "Desafios perfeitos").textContent(), "1");
      await section(late, "Precisão geral").getByText(/acertos em 4 questões$/).waitFor();
      const evolution = section(late, "Histórico");
      await evolution.getByRole("row").filter({ hasText: "Parcial" }).getByText("1 de 1 · 100%").waitFor();
      await evolution.getByRole("row").filter({ hasText: "Concluído" }).getByText("3 de 3 · 100%").waitFor();
      await late.reload();
      assert.equal(await metric(late, "Desafios perfeitos").textContent(), "1");
      await late.screenshot({ path: join(evidence, "360-two-days-statistics.png"), fullPage: true });
    });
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
