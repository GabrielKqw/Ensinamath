import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href
  : "playwright");
const easyCorrect = process.env.E2E_EASY_CORRECT;
const mediumIncorrect = process.env.E2E_MEDIUM_INCORRECT;
assert.match(easyCorrect ?? "", /^[A-E]$/, "Informe a letra correta da questão fácil em E2E_EASY_CORRECT.");
assert.match(mediumIncorrect ?? "", /^[A-E]$/, "Informe uma letra incorreta da questão média em E2E_MEDIUM_INCORRECT.");
const base = new URL(process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000/");
const evidence = await mkdtemp(join(tmpdir(), "ensinamath-whiteboard-e2e-"));
const button = (page, name) => page.getByRole("button", { name, exact: true });
const canvas = (page) => page.locator("canvas[aria-label]");
const modal = (page) => page.getByRole("dialog", { name: "Rascunho", exact: true });
const difficulty = (page, label) => page.getByRole("navigation", { name: "Dificuldade do desafio" }).getByRole("link", { name: label, exact: true });
const radio = (page, letter) => page.getByRole("radio", { name: new RegExp("^Alternativa " + letter + " ") });
const focused = (locator) => locator.evaluate((element) => element === document.activeElement);
const actionRequest = (request) => request.method() === "POST" && Boolean(request.headers()["next-action"]);
const frame = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

async function open(page, mode) {
  await button(page, "Abrir rascunho").press("Enter");
  await canvas(page).waitFor();
  await page.waitForFunction(() => document.querySelector("canvas[aria-label]")?.width > 0);
  assert.equal(await page.locator("canvas").count(), 2);
  assert.equal(await modal(page).isVisible(), mode === "modal");
}

async function closed(page) {
  await canvas(page).waitFor({ state: "detached" });
  assert.equal(await page.locator("canvas").count(), 0);
  assert.equal(await button(page, "Abrir rascunho").getAttribute("aria-expanded"), "false");
}

async function closeDesktop(page) {
  await button(page, "Fechar rascunho").click();
  await closed(page);
  assert.ok(await focused(button(page, "Abrir rascunho")));
}

async function navigate(page, label, key) {
  await difficulty(page, label).click();
  await page.waitForURL(new URL("?difficulty=" + key, base).href);
  assert.equal(await difficulty(page, label).getAttribute("aria-current"), "page");
  await closed(page);
}

async function position(page, [x, y]) {
  const box = await canvas(page).boundingBox();
  assert.ok(box);
  return { x: box.x + box.width * x, y: box.y + box.height * y };
}

async function drag(page, from, to, finish = true) {
  const start = await position(page, from);
  const end = await position(page, to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 8 });
  if (finish) await page.mouse.up();
}

async function raster(page, layer = canvas(page)) {
  await frame(page);
  const snapshot = await layer.evaluate((element) => {
    const copy = document.createElement("canvas");
    copy.width = element.width;
    copy.height = element.height;
    const context = copy.getContext("2d", { willReadFrequently: true });
    context.drawImage(element, 0, 0);
    const pixels = context.getImageData(0, 0, copy.width, copy.height).data;
    const alpha = [];
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] >= 32) alpha.push(i >>> 2);
    return { width: copy.width, height: copy.height, alpha };
  });
  return {
    width: snapshot.width,
    height: snapshot.height,
    ink: snapshot.alpha.length,
    mask: createHash("sha256").update(snapshot.alpha.join(",")).digest("hex"),
  };
}

async function blank(page) {
  assert.equal((await raster(page)).ink, 0);
  assert.ok(await button(page, "Desfazer").isDisabled());
}

async function checkWidth(page) {
  const width = page.viewportSize().width;
  assert.ok(await page.evaluate((expected) => {
    const dialog = document.querySelector("dialog[data-scratchpad-dialog][open]");
    return document.documentElement.scrollWidth <= expected && (!dialog || dialog.scrollWidth <= dialog.clientWidth);
  }, width));
}

async function desktop(page) {
  await page.goto(base.href);
  await closed(page);
  await open(page, "desktop");
  assert.ok(await focused(button(page, "Fechar rascunho")));
  await blank(page);

  await drag(page, [.30, .42], [.70, .42]);
  await button(page, "Vermelho").click();
  assert.equal(await button(page, "Vermelho").getAttribute("aria-pressed"), "true");
  await drag(page, [.30, .59], [.70, .59]);
  const drawn = await raster(page);
  assert.ok(drawn.ink > 0);

  await button(page, "Borracha").click();
  await drag(page, [.50, .33], [.50, .68]);
  const erased = await raster(page);
  assert.ok(erased.ink > 0 && erased.ink < drawn.ink);
  await radio(page, easyCorrect).check();
  await page.keyboard.press("Control+z");
  assert.deepEqual(await raster(page), erased);
  await canvas(page).press("Control+z");
  assert.deepEqual(await raster(page), drawn);
  await button(page, "Refazer").click();
  assert.deepEqual(await raster(page), erased);

  await button(page, "Limpar rascunho").click();
  assert.equal((await raster(page)).ink, 0);
  await button(page, "Desfazer").click();
  assert.deepEqual(await raster(page), erased);
  await closeDesktop(page);
  await open(page, "desktop");
  assert.deepEqual(await raster(page), erased);
  assert.equal(await button(page, "Borracha").getAttribute("aria-pressed"), "true");

  await button(page, "Confirmar resposta").click();
  await page.getByText("Você acertou!", { exact: true }).waitFor();
  await page.locator("main details summary").press("Enter");
  await page.getByText("Alternativa correta: " + easyCorrect + ".", { exact: true }).waitFor();
  await checkWidth(page);
  await page.screenshot({ path: join(evidence, "desktop.png") });

  await navigate(page, "Média", "medium");
  await open(page, "desktop");
  await blank(page);
  await drag(page, [.32, .35], [.48, .64]);
  const medium = await raster(page);
  assert.ok(medium.ink > 0);
  assert.notEqual(medium.mask, erased.mask);
  await radio(page, mediumIncorrect).check();
  await button(page, "Confirmar resposta").click();
  await page.getByText("Você errou.", { exact: true }).waitFor();

  await navigate(page, "Difícil", "hard");
  await open(page, "desktop");
  await blank(page);
  await drag(page, [.62, .34], [.68, .64]);
  const hard = await raster(page);
  assert.ok(hard.ink > 0);
  assert.notEqual(hard.mask, medium.mask);
  await page.goBack();
  await page.getByText("Você errou.", { exact: true }).waitFor();
  await closed(page);
  await open(page, "desktop");
  assert.deepEqual(await raster(page), medium);
  await page.goBack();
  await page.getByText("Você acertou!", { exact: true }).waitFor();
  await closed(page);
  await open(page, "desktop");
  assert.deepEqual(await raster(page), erased);
  await page.goForward();
  await page.goForward();
  await page.waitForURL(new URL("?difficulty=hard", base).href);
  await difficulty(page, "Difícil").and(page.locator('[aria-current="page"]')).waitFor();
  await closed(page);
  await open(page, "desktop");
  assert.deepEqual(await raster(page), hard);
  await page.reload();
  await closed(page);
  await open(page, "desktop");
  assert.deepEqual(await raster(page), hard);
  await button(page, "Desfazer").click();
  assert.equal((await raster(page)).ink, 0);
  await button(page, "Refazer").click();
  assert.deepEqual(await raster(page), hard);
}

async function responsive(page) {
  await page.goto(base.href);
  await open(page, "desktop");
  await button(page, "Vermelho").click();
  await drag(page, [.35, .56], [.61, .56]);
  const saved = await raster(page);
  assert.ok(saved.ink > 0);
  await button(page, "Recolher barra lateral").click();
  await button(page, "Expandir barra lateral").click();
  assert.deepEqual(await raster(page), saved);
  await button(page, "Configurações").click();
  await page.getByRole("radio", { name: "Escuro", exact: true }).check();
  await button(page, "Fechar configurações").click();
  await page.waitForFunction(() => document.documentElement.classList.contains("dark"));
  assert.deepEqual(await raster(page), saved);

  await drag(page, [.37, .35], [.60, .35], false);
  await page.setViewportSize({ width: 390, height: 760 });
  await modal(page).waitFor();
  await page.mouse.up();
  await page.waitForFunction(() => document.querySelector("canvas[aria-label]")?.width > 0);
  assert.ok((await raster(page)).ink > 0);
  assert.equal(await page.locator("canvas").count(), 2);
  assert.ok(await focused(button(page, "Voltar à questão")));
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY), "hidden");
  assert.equal(await radio(page, easyCorrect).evaluate((element) => {
    element.focus();
    return element === document.activeElement;
  }), false);
  for (let i = 0; i < 18; i++) {
    await page.keyboard.press(i < 13 ? "Tab" : "Shift+Tab");
    assert.ok(await page.evaluate(() => document.activeElement === document.body ||
      document.activeElement.closest("dialog[data-scratchpad-dialog][open]")));
  }
  await checkWidth(page);
  await page.screenshot({ path: join(evidence, "mobile.png") });
  await page.keyboard.press("Escape");
  await closed(page);
  assert.ok(await focused(button(page, "Abrir rascunho")));

  await page.evaluate(() => {
    window.scrollTo(0, 100);
    document.querySelector('[aria-label="Abrir rascunho"]').focus({ preventScroll: true });
  });
  const scroll = await page.evaluate(() => scrollY);
  assert.ok(scroll > 0);
  await page.keyboard.press("Enter");
  await modal(page).waitFor();
  await page.mouse.move(4, 170);
  await page.mouse.wheel(0, 300);
  await frame(page);
  assert.equal(await page.evaluate(() => scrollY), scroll);
  await page.keyboard.press("Escape");
  await closed(page);
  assert.notEqual(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY), "hidden");
  assert.equal(await page.evaluate(() => scrollY), scroll);

  await open(page, "modal");
  const mobileDraft = await raster(page);
  const point = await position(page, [.55, .35]);
  await page.touchscreen.tap(point.x, point.y);
  assert.ok((await raster(page)).ink > mobileDraft.ink);
  await button(page, "Desfazer").click();
  assert.deepEqual(await raster(page), mobileDraft);
  await page.setViewportSize({ width: 1440, height: 900 });
  await button(page, "Fechar rascunho").waitFor();
  assert.deepEqual(await raster(page), saved);

  await button(page, "Configurações").click();
  await page.setViewportSize({ width: 390, height: 760 });
  await modal(page).waitFor();
  await page.locator("#desktop-sidebar dialog[open]").waitFor({ state: "detached" });
  assert.ok(await focused(button(page, "Voltar à questão")));
  await page.keyboard.press("Escape");
  await closed(page);
  assert.ok(await focused(button(page, "Abrir rascunho")));
}

async function concurrent(page) {
  const hold = Promise.withResolvers();
  const pending = Promise.withResolvers();
  let submissions = 0;
  await page.route("**/*", async (route) => {
    if (!actionRequest(route.request())) return route.continue();
    submissions++;
    if (submissions === 1) return route.fulfill({ status: 200, contentType: "text/plain", body: "Resposta interrompida" });
    pending.resolve();
    await hold.promise;
    return route.continue();
  });

  try {
    await page.goto(base.href);
    await open(page, "desktop");
    await drag(page, [.31, .41], [.59, .41]);
    const saved = await raster(page);
    await radio(page, easyCorrect).check();
    await button(page, "Confirmar resposta").click();
    await page.getByText("A correção está temporariamente indisponível. Tente novamente.", { exact: true }).waitFor();
    assert.ok(await radio(page, easyCorrect).isChecked());
    await button(page, "Confirmar resposta").click();
    await page.getByText("Corrigindo resposta…", { exact: true }).waitFor();
    await pending.promise;

    await drag(page, [.34, .63], [.67, .63], false);
    await difficulty(page, "Média").press("Enter");
    await page.waitForURL(new URL("?difficulty=medium", base).href);
    await closed(page);
    await page.mouse.up();
    await open(page, "desktop");
    await blank(page);
    await radio(page, mediumIncorrect).check();
    const response = page.waitForResponse((reply) => actionRequest(reply.request()));
    hold.resolve();
    assert.ok((await response).ok());
    assert.ok(await radio(page, mediumIncorrect).isChecked());
    assert.equal(await page.locator("main details").count(), 0);
    await navigate(page, "Fácil", "easy");
    await page.getByText("Você acertou!", { exact: true }).waitFor();
    await open(page, "desktop");
    assert.deepEqual(await raster(page), saved);
    assert.equal(submissions, 2);
  } finally {
    hold.resolve();
  }
}

async function preview(page) {
  await page.goto(base.href);
  await open(page, "desktop");
  await button(page, "Fina").click();
  const start = await position(page, [.28, .46]);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (let i = 1; i <= 18; i++) {
    const point = await position(page, [.28 + i * .023, i % 2 ? .59 : .46]);
    await page.mouse.move(point.x, point.y);
    await frame(page);
  }
  const shown = await raster(page, page.locator('canvas[aria-hidden="true"]'));
  assert.ok(shown.ink > 0);
  await page.mouse.up();
  assert.deepEqual(await raster(page), shown);
}

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_BROWSER });
const results = [];
try {
  for (const run of [desktop, responsive, concurrent, preview]) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      colorScheme: "light",
      hasTouch: run === responsive,
      deviceScaleFactor: run === preview ? 1.25 : 1,
    });
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (["warning", "error"].includes(message.type())) errors.push(message.text());
    });
    try {
      await run(page);
      assert.deepEqual(errors, []);
      results.push({ name: run.name, status: "passed" });
      console.log(run.name, "PASS");
    } catch (error) {
      results.push({ name: run.name, status: "failed", error: error.stack, console: errors });
      console.error(error);
      process.exitCode = 1;
      await page.screenshot({ path: join(evidence, run.name + "-failure.png") }).catch(console.error);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
  await writeFile(join(evidence, "playwright.json"), JSON.stringify(results, null, 2));
  console.log(evidence);
}
