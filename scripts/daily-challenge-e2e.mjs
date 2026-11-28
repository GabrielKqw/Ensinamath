import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href
  : "playwright");
const base = new URL(process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000/");
const evidence = await mkdtemp(join(tmpdir(), "ensinamath-e2e-"));
const questions = {
  easy: ["Fácil", "Geometria plana", "C", "Você acertou!", "Multiplique os lados do terreno", "rectangle-cutout-c"],
  medium: ["Média", "Progressão aritmética", "D", "Você errou.", "Cada fileira do segundo grupo", "theater-rows-d"],
  hard: ["Difícil", "Funções quadráticas", "B", "Você acertou!", "equivale a exigir duas", "quadratic-root-parameter-b"],
};
const bodyText = async (response) => (await response.body()).toString("utf8");
const isAction = (request) => request.method() === "POST" && Boolean(request.headers()["next-action"]);
const button = (page) => page.getByRole("button", { name: "Confirmar resposta", exact: true });
const status = (page) => page.getByRole("main").getByRole("status");
const details = (page) => page.locator("main details");
const radio = (page, letter) => page.getByRole("radio", { name: new RegExp("^Alternativa " + letter + " ") });
const questionUrl = (difficulty) => new URL("?difficulty=" + difficulty, base).href;

function assertPublic(body) {
  assert.ok(!body.includes("correctAlternativeId"));
  for (const [, , , , marker] of Object.values(questions)) assert.ok(!body.includes(marker));
}

async function show(page, difficulty) {
  const [label, subject] = questions[difficulty];
  await page.getByRole("heading", { name: subject, exact: true }).waitFor();
  assert.equal(await page.getByRole("link", { name: label, exact: true }).getAttribute("aria-current"), "page");
}

async function navigate(page, difficulty) {
  await page.getByRole("link", { name: questions[difficulty][0], exact: true }).click();
  await page.waitForURL(questionUrl(difficulty));
  await show(page, difficulty);
}

async function confirm(page, difficulty) {
  assert.equal(await details(page).count(), 0);
  const reply = page.waitForResponse((response) => isAction(response.request()));
  await button(page).press("Enter");
  const response = await reply;
  const body = await bodyText(response);
  const argumentsSent = JSON.parse(response.request().postData());
  assert.equal(argumentsSent.length, 2);
  assert.ok(argumentsSent.every((argument) => typeof argument === "string"));
  assert.match(body, /<math\b/);
  const [, , , , marker, correctId] = questions[difficulty];
  assert.ok(body.includes(marker));
  assert.ok(body.includes('"correctAlternativeId":"' + correctId + '"'));
  assert.equal((body.match(/"correctAlternativeId":/g) ?? []).length, 1);
  for (const [, , , , other] of Object.values(questions)) {
    if (other !== marker) assert.ok(!body.includes(other));
  }
}

async function openResolution(page, difficulty) {
  const [, , correct, message, marker] = questions[difficulty];
  await status(page).getByText(message, { exact: true }).waitFor();
  assert.ok(await radio(page, correct).isDisabled());
  assert.equal(await page.locator('main input[type="radio"]:not(:disabled)').count(), 0);
  const summary = details(page).locator("summary");
  assert.equal(await details(page).getAttribute("open"), null);
  await summary.press("Enter");
  await details(page).getByText(marker, { exact: false }).first().waitFor();
  assert.ok(await summary.evaluate((element) => element === document.activeElement && element.matches(":focus-visible")));
  assert.ok(await details(page).getByText("Alternativa correta: " + correct + ".", { exact: true }).isVisible());
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), page.viewportSize().width);
  return summary;
}

async function integrated(page, width, theme) {
  assertPublic(await bodyText(await page.goto(base.href)));
  await show(page, "easy");
  await page.waitForFunction((value) => document.documentElement.classList.contains(value), theme);
  assert.ok(await button(page).isDisabled());
  assert.equal(await details(page).count(), 0);
  const shellControl = page.getByRole("button", { name: width === 360 ? "Abrir menu" : "Recolher barra lateral" });
  assert.ok(await shellControl.isVisible());
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => document.activeElement.id), "main-content");
  await shellControl.press("Enter");
  if (width === 360) {
    const menu = page.getByRole("dialog", { name: "Menu de navegação" });
    await menu.waitFor();
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "hidden" });
  } else {
    await page.getByRole("button", { name: "Expandir barra lateral" }).press("Enter");
  }
  await navigate(page, "easy");
  await radio(page, "B").press("Space");
  await page.keyboard.press("ArrowDown");
  assert.ok(await radio(page, "C").isChecked());
  assert.ok(await radio(page, "C").evaluate((element) => element.matches(":focus-visible")));
  await confirm(page, "easy");
  const summary = await openResolution(page, "easy");
  await summary.press("Space");
  assert.equal(await details(page).getAttribute("open"), null);
  await navigate(page, "medium");
  assert.ok(await button(page).isDisabled());
  await radio(page, "A").check();
  await confirm(page, "medium");
  await openResolution(page, "medium");
  assert.ok(await page.getByText("Sua resposta incorreta", { exact: true }).isVisible());
  if (width === 360 && theme === "dark") {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: join(evidence, "360px-dark-incorrect.png"), fullPage: true });
  }
  await navigate(page, "hard");
  assert.ok(await button(page).isDisabled());
  await radio(page, "B").check();
  await confirm(page, "hard");
  await openResolution(page, "hard");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: join(evidence, width + "px-" + theme + ".png"), fullPage: true });
  await page.goBack();
  await show(page, "medium");
  await openResolution(page, "medium");
  await page.goBack();
  await show(page, "easy");
  await openResolution(page, "easy");
  await page.goForward();
  await show(page, "medium");
  await page.goForward();
  await show(page, "hard");
  await openResolution(page, "hard");
  assertPublic(await bodyText(await page.reload()));
  await show(page, "hard");
  assert.equal(await details(page).count(), 0);
  assert.equal(await page.locator("main input:checked").count(), 0);
  assert.ok(await button(page).isDisabled());
  for (const difficulty of Object.keys(questions)) {
    assertPublic(await bodyText(await page.request.get(questionUrl(difficulty))));
    const reply = await page.request.get(questionUrl(difficulty) + "&_rsc=sprint-review", { headers: { RSC: "1" } });
    assert.match(reply.headers()["content-type"], /text\/x-component/);
    assertPublic(await bodyText(reply));
  }
}

async function recoveryAndRace(page) {
  const started = Promise.withResolvers();
  const delayed = Promise.withResolvers();
  let attempts = 0;
  await page.route("**/*", async (route) => {
    if (!isAction(route.request())) return route.continue();
    attempts++;
    if (attempts === 1) return route.fulfill({ status: 200, contentType: "text/plain", body: "Invalid transport response" });
    if (attempts === 2) return route.continue({ postData: JSON.stringify(["rectangle-cutout", "theater-rows-a"]) });
    started.resolve();
    await delayed.promise;
    return route.continue();
  });
  try {
    await page.goto(base.href);
    await radio(page, "C").check();
    await button(page).click();
    await status(page).getByText("Não foi possível enviar a resposta. Tente novamente.", { exact: true }).waitFor();
    assert.equal(await details(page).count(), 0);
    assert.ok(await radio(page, "C").isChecked());
    const invalidReply = page.waitForResponse((response) => isAction(response.request()));
    await button(page).click();
    const invalidBody = await bodyText(await invalidReply);
    assertPublic(invalidBody);
    assert.ok(invalidBody.includes('"ok":false'));
    await status(page).getByText("Não foi possível validar a resposta. Tente novamente.", { exact: true }).waitFor();
    assert.equal(await details(page).count(), 0);
    assert.ok(await radio(page, "C").isChecked());
    const request = page.waitForRequest(isAction);
    await button(page).evaluate((element) => { element.click(); element.click(); });
    await request;
    await started.promise;
    await status(page).getByText("Corrigindo resposta…", { exact: true }).waitFor();
    await navigate(page, "medium");
    await radio(page, "A").check();
    delayed.resolve();
    await navigate(page, "easy");
    await openResolution(page, "easy");
    await navigate(page, "medium");
    assert.ok(await radio(page, "A").isChecked());
    assert.ok(await button(page).isEnabled());
    assert.equal(await details(page).count(), 0);
    assert.equal(attempts, 3);
  } finally {
    delayed.resolve();
  }
}

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_BROWSER });
const results = [];
async function scenario(name, width, theme, run) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme, hasTouch: width === 360 });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (["warning", "error"].includes(message.type())) errors.push(message.text());
  });
  try {
    await run(page, width, theme);
    assert.deepEqual(errors, []);
    results.push({ name, width, theme, status: "passed" });
    console.log(name, width, theme, "PASS");
  } finally {
    await page.close();
  }
}

try {
  for (const width of [360, 768, 1440]) {
    for (const theme of ["light", "dark"]) await scenario("integrated", width, theme, integrated);
  }
  await scenario("recovery and race", 360, "light", recoveryAndRace);
  await writeFile(join(evidence, "playwright.json"), JSON.stringify(results, null, 2));
  console.log(evidence);
} finally {
  await browser.close();
}
