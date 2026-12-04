import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdirSync, readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { Client } from "pg";
import { api, site } from "./stack.mjs";

const emailA = "estudante-a@ensinamath.test";
const emailB = "estudante-b@ensinamath.test";
const sessionCookie = "ensinamath-google-auth";
const googleButton = "Continuar com Google";
const solution = "Resolução do item de teste.";
const log = (message) => console.log("ok - " + message);

async function until(check, message, timeout = 15_000) {
  const end = Date.now() + timeout;
  do {
    const result = await check().catch(() => null);
    if (result) return result;
    await wait(250);
  } while (Date.now() < end);
  assert.fail(message);
}

async function seed(admin) {
  await admin.query(readFileSync("scripts/db-integration/editorial-fixtures.sql", "utf8"));
  await admin.query(`
    UPDATE question_catalog.question_versions SET math_review_methods = ARRAY['human'];
    UPDATE question_grading.question_answers SET solution = '[{"kind":"text","text":"${solution}"},{"kind":"math","latex":"x^2=4"}]';
    SELECT question_editorial.approve_version(id) FROM question_catalog.question_versions;
    INSERT INTO challenge_admin.daily_challenge_items (id, challenge_id, version_id, question_id, difficulty)
    SELECT md5(days.offset_days || ':' || v.question_id)::uuid, md5('day-' || days.offset_days)::uuid, v.id, v.question_id, v.difficulty
    FROM question_catalog.question_versions v
    JOIN (VALUES (-1, 4, 6), (0, 1, 3), (10, 7, 9)) AS days(offset_days, low, high)
      ON split_part(v.question_id, '-', 2)::integer BETWEEN days.low AND days.high;
    SELECT challenge_admin.publish_challenge(md5('day-' || days.offset_days)::uuid)
    FROM (VALUES (-1), (0), (10)) AS days(offset_days);
  `);
  return (await admin.query(`
    SELECT d.challenge_date::text AS date, i.challenge_id AS "challengeId", i.id AS "itemId", i.difficulty
    FROM challenge_admin.daily_challenge_items i JOIN challenge_admin.daily_challenges d ON d.id = i.challenge_id
    ORDER BY d.challenge_date, i.difficulty`)).rows;
}

export async function start(env) {
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3116"],
    { env: { ...process.env, ...env }, stdio: ["ignore", "ignore", "inherit"], windowsHide: true });
  const exited = once(child, "exit");
  const stop = async () => { child.kill(); await exited; };
  try {
    await until(async () => (await fetch(site + "/api/study-progress")).ok, "Next.js não iniciou. Rode o build.");
    return stop;
  } catch (error) {
    await stop();
    throw error;
  }
}

async function localGoogleCode(admin, auth, email, challenge) {
  const { rows } = await admin.query("SELECT id FROM auth.users WHERE email = $1", [email]);
  const userId = rows[0]?.id ?? randomUUID();
  if (!rows.length) {
    const created = await auth.createUser({
      id: userId, email, email_confirm: true, app_metadata: { provider: "google", providers: ["google"] },
    });
    assert.equal(created.error, null);
    await admin.query(`
      UPDATE auth.identities SET provider = 'google', identity_data = identity_data || '{"email_verified":true}'
      WHERE user_id = $1 AND provider = 'email'
    `, [userId]);
  }
  const code = randomUUID();
  // Substitute the Google response only. GoTrue still checks and consumes its real PKCE grant.
  await admin.query(`
    INSERT INTO auth.flow_state (id, user_id, auth_code, code_challenge_method, code_challenge,
      provider_type, authentication_method, provider_access_token, provider_refresh_token, created_at, updated_at, auth_code_issued_at)
    VALUES ($1, $2, $3, 's256', $4, 'google', 'oauth', 'synthetic-provider-token', '', now(), now(), now())
  `, [randomUUID(), userId, code, challenge]);
  return code;
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
const heading = (page, name) => page.getByRole("heading", { name, exact: true });
const text = (page, value) => page.getByText(value, { exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });
const stats = "/api/study-progress";
const progress = async (page) => (await page.request.get(site + stats)).json();
const mutate = (page, payload, origin = site) => page.request.post(site + stats,
  { headers: { Origin: origin, "Content-Type": "application/json" }, data: payload });
const access = (key, bearer) => createClient(api, key, {
  auth: { persistSession: false, autoRefreshToken: false },
  ...(bearer ? { accessToken: async () => bearer } : {}),
});

async function browserSession(page) {
  const cookies = (await page.context().cookies()).filter(({ name }) => name === sessionCookie || name.startsWith(sessionCookie + "."));
  assert.ok(cookies.length > 0 && cookies.every(({ httpOnly, sameSite }) => httpOnly && sameSite === "Lax"));
  const encoded = cookies.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })).map(({ value }) => value).join("");
  const session = JSON.parse(Buffer.from(encoded.replace(/^base64-/, ""), "base64url").toString("utf8"));
  assert.equal(Object.hasOwn(session, "provider_token"), false);
  assert.equal(Object.hasOwn(session, "provider_refresh_token"), false);
  return session;
}

async function checkAccountLayout(page) {
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme });
    await page.locator("html." + colorScheme).waitFor({ state: "attached" });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  }
}

async function grade(page, index) {
  await page.getByRole("radio").nth(index).click();
  await button(page, "Confirmar resposta").click();
  await text(page, "Ver resolução comentada").click();
  await text(page, solution).waitFor();
  await page.locator("details[open] .katex").waitFor();
}

export async function testBrowser(stack) {
  const auth = access(stack.env.SUPABASE_AUTH_ADMIN_KEY).auth.admin;
  async function google(page, email, { label = googleButton, outcome = "conectado", wrongVerifier = false } = {}) {
    const callback = Promise.withResolvers();
    await page.route(api + "/auth/v1/authorize?*", async (route) => {
      try {
        const search = new URL(route.request().url()).searchParams;
        assert.equal(search.get("provider"), "google");
        assert.equal(search.get("prompt"), "select_account");
        assert.deepEqual(search.get("scopes").split(" ").sort(), ["email", "openid", "profile"]);
        assert.equal(search.get("code_challenge_method").toLowerCase(), "s256");
        const challenge = search.get("code_challenge");
        assert.match(challenge, /^[\w-]{43}$/);
        const target = new URL(search.get("redirect_to"));
        assert.equal(target.href, site + "/auth/callback");
        if (outcome === "oauth-cancelado" || outcome === "oauth-indisponivel") {
          target.searchParams.set("error", outcome === "oauth-cancelado" ? "access_denied" : "server_error");
          target.searchParams.set("error_description", "provider detail ignored");
        }
        else target.searchParams.set("code", await localGoogleCode(stack.admin, auth, email, wrongVerifier ? "A".repeat(43) : challenge));
        target.searchParams.set("next", "https://example.invalid/");
        await route.fulfill({ status: 302, headers: { location: target.href } });
        callback.resolve(target.href);
      } catch (error) {
        await route.abort();
        callback.reject(error);
      }
    }, { times: 1 });
    const redirected = page.waitForResponse((response) => response.url().startsWith(site + "/auth/callback?"));
    await button(page, label).click();
    const [url, response] = await Promise.all([callback.promise, redirected]);
    assert.equal(response.headers().location, site + "/conta?estado=" + outcome);
    assert.equal(response.headers()["cache-control"], "private, no-store");
    assert.equal(new URL(url).origin, site);
    return url;
  }
  async function login(page, email) {
    await page.goto(site + "/conta");
    await button(page, googleButton).waitFor();
    await checkAccountLayout(page);
    const url = await google(page, email);
    await heading(page, "Sua conta").waitFor();
    assert.equal((await progress(page)).profile.email, email);
    await browserSession(page);
    return url;
  }
  const items = await seed(stack.admin);
  const grader = new Client({ connectionString: stack.env.DATABASE_GRADING_URL });
  try {
    await grader.connect();
    for (const item of [items[0], items.at(-1)]) {
      const { rows: [row] } = await grader.query("SELECT challenge_access.grade_item($1, $2) AS result",
        [item.itemId, "option-1"]);
      assert.equal(row.result, null);
    }
  } finally {
    await grader.end();
  }
  const playwrightPath = process.env.PLAYWRIGHT_MODULE;
  const { chromium } = await import(playwrightPath ? pathToFileURL(playwrightPath).href : "playwright");
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_BROWSER });
  let stop;
  try {
    stop = await start({ ...stack.env, ACCOUNTS_ENABLED: "0" });
    const desktop = await browser.newContext();
    const a = await desktop.newPage();
    a.setDefaultTimeout(10_000);
    const initial = await a.goto(site);
    assert.equal(initial.status(), 200);
    assert.doesNotMatch(await initial.text(), /Resolução do item de teste\.|correctAlternativeId/);
    assert.doesNotMatch(await (await a.request.get(site, { headers: { RSC: "1" } })).text(),
      /Resolução do item de teste\.|correctAlternativeId/);
    assert.equal((await progress(a)).status, "disabled");
    for (const [path, data] of [
      ["/api/account", { action: "google" }],
      [stats, { action: "import", confirmed: true, answers: [] }],
    ]) {
      const response = await a.request.post(site + path, { headers: { Origin: site }, data });
      assert.equal(response.status(), 503);
      assert.equal((await response.json()).status, "disabled");
    }
    assert.equal((await a.request.get(site + "/auth/callback", { maxRedirects: 0 })).status(), 503);
    assert.equal((await a.request.head(site + "/auth/callback")).status(), 503);
    await button(a, "Iniciar cronômetro").click();
    await button(a, "Abrir rascunho").click();
    const canvas = a.locator("canvas[aria-label]");
    await canvas.click({ position: { x: 30, y: 30 } });
    await button(a, "Fechar rascunho").click();
    await grade(a, 1);
    await a.reload();
    await text(a, solution).waitFor({ state: "attached" });
    log("contas desativadas com credenciais presentes, rotas privadas bloqueadas e estudo anônimo preservado");
    await stop();
    stop = await start(stack.env);

    const mobile = await browser.newPage({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
    const b = await browser.newPage({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
    mobile.setDefaultTimeout(10_000);
    b.setDefaultTimeout(10_000);
    const shots = process.env.ACCOUNT_TEST_SCREENSHOTS;
    if (shots) {
      mkdirSync(shots, { recursive: true });
      for (const [name, page] of [["desktop", a], ["mobile", mobile]]) {
        await page.goto(site + "/conta");
        await heading(page, "Entrar").waitFor();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
        await page.screenshot({ path: shots + "/entrar-" + name + ".png" });
      }
    }
    await a.goto(site + "/conta");
    for (const [origin, action] of [[site, "login"], [site, "recover"], ["https://example.invalid", "google"]]) {
      const response = await a.request.post(site + "/api/account", { headers: { Origin: origin }, data: { action } });
      assert.equal(response.status(), 400);
    }
    assert.equal((await a.request.get(site + "/auth/confirm")).status(), 404);
    assert.equal(await a.locator('input[type="email"], input[type="password"]').count(), 0);
    await google(a, emailA, { outcome: "oauth-cancelado" });
    await text(a, "A autorização no Google foi cancelada. Você pode tentar novamente.").waitFor();
    await google(a, emailA, { outcome: "oauth-indisponivel" });
    await text(a, "Não foi possível concluir a autorização com Google. Tente novamente.").waitFor();
    await google(a, emailA, { outcome: "oauth-invalido", wrongVerifier: true });
    await heading(a, "Entrar").waitFor();
    assert.equal((await progress(a)).status, "anonymous");
    const confirmUrl = await login(a, emailA);
    const original = await progress(a);
    const owner = original.profile.id;
    assert.equal(original.answers.length, 0);
    assert.equal((await a.request.get(site + stats)).headers()["cache-control"], "private, no-store");
    assert.equal((await a.request.get(confirmUrl, { maxRedirects: 0 })).headers().location, site + "/conta?estado=oauth-invalido");
    assert.equal((await mobile.request.get(confirmUrl, { maxRedirects: 0 })).headers().location, site + "/conta?estado=oauth-invalido");
    assert.equal(await button(a, "Importar histórico").isEnabled(), false);
    await a.getByLabel("Quero associar esse histórico à minha conta.").check();
    const alterImport = (route) => {
      const request = route.request();
      if (request.method() !== "POST") return route.continue();
      const payload = request.postDataJSON();
      return route.continue({ postData: { ...payload, answers: payload.answers.map((answer) => ({ ...answer, correct: true, elapsedMs: 1 })) } });
    };
    await a.route("**" + stats, alterImport);
    const [importResponse] = await Promise.all([
      a.waitForResponse((response) => response.url() === site + stats && response.request().method() === "POST"),
      button(a, "Importar histórico").click(),
    ]);
    await a.unroute("**" + stats, alterImport);
    assert.equal(importResponse.status(), 200, "O histórico anônimo deve ser aceito na conta.");
    await text(a, "Histórico do navegador importado.").waitFor();
    const imported = (await progress(a)).answers[0];
    assert.equal(imported.correct, true);
    assert.equal(imported.origin, "imported");
    assert.ok(imported.subject?.id);
    assert.equal(imported.elapsedMs, 1);
    const { itemId, challengeId, date, alternativeId, elapsedMs } = imported;
    const entry = { itemId, challengeId, date, alternativeId, elapsedMs, correct: false };
    const form = { action: "import", confirmed: true, expected: owner, answers: [entry] };
    assert.equal((await mutate(a, { ...form, confirmed: false })).status(), 400);
    assert.equal((await mutate(a, { ...form, answers: [{ ...entry, owner_id: owner }] })).status(), 400);
    assert.equal((await mutate(a, { ...form, answers: [{ ...entry, itemId: items[0].itemId }] })).status(), 422);
    assert.equal((await mutate(a, form, "https://example.invalid")).status(), 400);
    const future = items.at(-1);
    assert.equal((await mutate(a, { ...form, answers: [{ ...entry,
      itemId: future.itemId, challengeId: future.challengeId, date: future.date }] })).status(), 422);
    assert.equal((await mutate(a, form)).status(), 200);
    assert.equal((await progress(a)).answers[0].correct, true);
    log("Google simulado, PKCE real, cancelamento, código inválido, idempotência e importação consentida");

    await login(mobile, emailA);
    for (const page of [a, mobile]) {
      await page.goto(site + "/estatisticas");
      await text(page, "0 acertos em 0 questões").waitFor();
      await page.getByRole("table", { name: "Histórico" }).getByText("1 importada", { exact: true }).waitFor();
    }
    log("importação adulterada preservada no histórico sem alterar indicadores em dois dispositivos");
    await mobile.goto(site);
    await text(mobile, "Você errou.").waitFor();
    await text(mobile, "Ver resolução comentada").click();
    await mobile.locator("details[open] .katex").waitFor();
    for (const page of [a, mobile]) {
      await page.goto(site);
      await link(page, "Média").click();
      await page.getByRole("radio").first().waitFor();
    }
    await Promise.all([grade(a, 1), grade(mobile, 0)]);
    const winner = await until(async () => (await progress(a)).answers?.find((answer) => answer.difficulty === "medium"),
      "As correções concorrentes precisam sincronizar.");
    assert.equal(winner.origin, "server");
    await until(async () => (await progress(mobile)).answers?.find((answer) => answer.itemId === winner.itemId)?.correct === winner.correct,
      "O segundo dispositivo precisa recuperar o primeiro resultado.");
    assert.equal((await stack.admin.query("SELECT count(*)::int AS total FROM public.study_answers WHERE owner_id = $1 AND item_id = $2",
      [owner, winner.itemId])).rows[0].total, 1);
    for (const page of [a, mobile]) {
      await page.goto(site + "/estatisticas");
      await text(page, winner.correct ? "1 acerto em 1 questão" : "0 acertos em 1 questão").waitFor();
      await page.getByRole("table", { name: "Histórico" }).getByText("1 importada", { exact: true }).waitFor();
    }
    log("recuperação em dois contextos, concorrência e uma única resposta por item");

    const unavailable = (route) => route.abort();
    await a.route("**" + stats, unavailable);
    await a.goto(site + "/?difficulty=hard");
    await a.getByText("Não foi possível verificar sua sessão. Tente novamente após reconectar.", { exact: true }).waitFor();
    assert.equal(await a.getByRole("radio").first().isEnabled(), false);
    await a.unroute("**" + stats, unavailable);
    await a.evaluate(() => window.dispatchEvent(new Event("online")));

    await a.goto(site + "/?difficulty=medium");
    await button(a, "Resposta confirmada").waitFor();
    await link(a, "Difícil").click();
    await a.route("**" + stats, (route) => route.abort());
    await grade(a, 0);
    assert.equal((await progress(mobile)).answers.length, 2);
    await a.unroute("**" + stats);
    await a.evaluate(() => window.dispatchEvent(new Event("online")));
    await until(async () => (await progress(mobile)).answers?.length === 3, "A fila deve recuperar após reconexão.");
    log("correção durante falha de sincronização e recuperação da fila");

    await login(b, emailB);
    assert.equal((await progress(b)).answers.length, 0);
    assert.equal((await mutate(b, form)).status(), 401);
    const direct = access(stack.publicKey, (await browserSession(b)).access_token);
    assert.deepEqual((await direct.from("study_answers").select("correct").eq("owner_id", owner)).data, []);
    assert.ok((await direct.from("study_answers").insert({ owner_id: owner })).error);
    assert.ok((await direct.from("study_answers").update({ correct: true }).eq("owner_id", owner)).error);
    assert.ok((await direct.from("study_answers").delete().eq("owner_id", owner)).error);
    assert.ok((await direct.schema("question_grading").from("question_answers").select()).error);
    assert.ok((await access(stack.publicKey).from("study_answers").select()).error);
    log("RLS real, escritas diretas bloqueadas e gabaritos isolados");

    await a.goto(site + "/conta");
    await button(a, "Sair da conta").click();
    await heading(a, "Entrar").waitFor();
    await a.goto(site);
    await text(a, solution).waitFor({ state: "attached" });
    assert.equal(await a.evaluate(() => Object.keys(localStorage).some((key) => key.startsWith("ensinamath:account-data:"))), false);
    await login(a, emailB);
    assert.equal((await progress(a)).answers.length, 0);
    const logoutTab = await desktop.newPage();
    logoutTab.setDefaultTimeout(10_000);
    await logoutTab.goto(site + "/conta");
    await text(logoutTab, emailB).waitFor();
    const offline = (route) => route.abort();
    await a.goto(site);
    await link(a, "Difícil").click();
    await button(a, "Iniciar cronômetro").waitFor();
    await a.route("**" + stats, offline);
    await logoutTab.route("**" + stats, offline);
    await grade(a, 0);
    await button(logoutTab, "Sair da conta").click();
    await text(logoutTab, "As respostas pendentes serão perdidas se você sair agora.").waitFor();
    await button(logoutTab, "Cancelar saída").click();
    await text(logoutTab, emailB).waitFor();
    assert.ok(await a.evaluate(() => Object.keys(localStorage).some((key) => key.includes(":pending:"))));
    await logoutTab.unroute("**" + stats, offline);
    await button(logoutTab, "Sair da conta").click();
    await heading(logoutTab, "Entrar").waitFor();
    assert.equal((await progress(b)).answers.find((answer) => answer.difficulty === "hard")?.correct, true);
    await a.unroute("**" + stats, offline);
    await login(logoutTab, emailB);

    await a.goto(site);
    await button(a, "Iniciar cronômetro").waitFor();
    await a.route("**" + stats, offline);
    await logoutTab.route("**" + stats, offline);
    await grade(a, 1);
    await desktop.clearCookies({ name: /^ensinamath-google-auth(?:\.|$)/ });
    await a.unroute("**" + stats, offline);
    await logoutTab.unroute("**" + stats, offline);
    await logoutTab.goto(site + "/conta");
    await text(logoutTab, "Sua sessão expirou. Entre na mesma conta para retomar a sincronização.").waitFor();
    assert.ok(await a.evaluate(() => Object.keys(localStorage).some((key) => key.includes(":pending:"))));
    await button(logoutTab, "Trocar de conta").click();
    await text(logoutTab, "As respostas pendentes serão perdidas se você sair agora.").waitFor();
    await button(logoutTab, "Cancelar saída").click();
    await google(logoutTab, emailA, { outcome: "oauth-outra-conta" });
    await text(logoutTab, "Escolha a mesma conta do Google ou saia antes de trocar de conta.").waitFor();
    assert.equal((await progress(logoutTab)).status, "expired");
    await login(logoutTab, emailB);
    await until(async () => (await progress(b)).answers?.length === 2, "A mesma conta recupera a fila após expiração.");

    await a.goto(site);
    await link(a, "Média").click();
    await button(a, "Iniciar cronômetro").waitFor();
    await a.route("**" + stats, offline);
    await logoutTab.route("**" + stats, offline);
    await a.evaluate(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key.includes(":pending:")) throw new DOMException("Cota de teste", "QuotaExceededError");
        return set.call(this, key, value);
      };
    });
    await grade(a, 1);
    await button(logoutTab, "Sair da conta").click();
    await text(logoutTab, "As respostas pendentes serão perdidas se você sair agora.").waitFor();
    await button(logoutTab, "Cancelar saída").click();
    await logoutTab.evaluate(() => Object.defineProperty(navigator, "locks", { configurable: true, value: undefined }));
    await button(logoutTab, "Sair da conta").click();
    await button(logoutTab, "Descartar e sair").click();
    await heading(logoutTab, "Entrar").waitFor();
    assert.equal((await progress(b)).answers.length, 2);
    assert.equal(await a.evaluate(() => Object.keys(localStorage).some((key) => key.startsWith("ensinamath:account-data:"))), false);
    await a.unroute("**" + stats, offline);
    await logoutTab.unroute("**" + stats, offline);
    await login(logoutTab, emailB);
    log("saída com fila de outra aba, cancelamento, reentrada após expiração e descarte confirmado");

    const restoreSession = Promise.withResolvers();
    const requestedSession = Promise.withResolvers();
    await a.route("**" + stats, async (route) => {
      requestedSession.resolve();
      await restoreSession.promise;
      await route.continue();
    }, { times: 1 });
    try {
      await a.goto(site);
      await requestedSession.promise;
      assert.equal(await a.getByRole("radio").first().isEnabled(), false);
    } finally {
      restoreSession.resolve();
    }
    await link(a, "Média").click();
    const started = Promise.withResolvers();
    const release = Promise.withResolvers();
    const finished = Promise.withResolvers();
    const holdGrade = async (route) => {
      if (!route.request().headers()["next-action"]) return route.continue();
      const response = await route.fetch();
      started.resolve();
      await release.promise;
      try {
        await route.fulfill({ response });
        finished.resolve();
      } catch (error) {
        finished.resolve(error);
      }
    };
    await a.route("**/*", holdGrade);
    try {
      await a.getByRole("radio").first().click();
      await button(a, "Confirmar resposta").click();
      await Promise.race([started.promise, wait(8_000).then(() => assert.fail("A correção precisa chegar ao servidor."))]);
      await button(logoutTab, "Sair da conta").click();
      await heading(logoutTab, "Entrar").waitFor();
      await until(async () => await a.getByRole("radio").first().count() > 0
        && !await a.getByRole("radio").first().isChecked(), "O logout precisa limpar a seleção na outra aba.");
      release.resolve();
      const failure = await Promise.race([finished.promise, wait(8_000).then(() => new Error("A resposta antiga precisa ser entregue."))]);
      if (failure) throw failure;
    } finally {
      release.resolve();
      await a.unroute("**/*", holdGrade);
      await logoutTab.close();
    }
    assert.equal(await text(a, solution).count(), 0);
    assert.equal(await a.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("ensinamath:answer:")).length), 1);
    await login(a, emailA);
    log("logout entre abas, descarte da correção atrasada e troca de conta");

    const oldCookie = (await a.context().cookies()).find(({ name }) => name === sessionCookie);
    assert.ok(oldCookie?.httpOnly);
    await wait(21_000);
    assert.equal((await progress(a)).profile.id, owner);
    assert.notEqual((await a.context().cookies()).find(({ name }) => name === oldCookie.name)?.value, oldCookie.value);
    log("expiração e renovação por cookie HttpOnly");

    if (shots) {
      await mobile.goto(site + "/conta");
      if (!(await progress(mobile)).profile) await login(mobile, emailA);
      else await heading(mobile, "Sua conta").waitFor();
      for (const [name, page] of [["desktop", a], ["mobile", mobile]]) {
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
        await page.screenshot({ path: shots + "/" + name + ".png" });
      }
    }
    const deleteBody = { action: "delete", expected: owner, confirmed: true };
    const deleteRequest = (page, data = deleteBody) => page.request.post(site + "/api/account", { headers: { Origin: site }, data });
    assert.equal((await deleteRequest(a)).status(), 403);
    await text(a, "Excluir conta").click();
    const verify = "Confirmar identidade com Google";
    await google(a, emailB, { label: verify, outcome: "oauth-outra-conta" });
    await text(a, "Escolha a mesma conta do Google ou saia antes de trocar de conta.").waitFor();
    assert.equal((await progress(a)).profile.id, owner);
    assert.equal((await deleteRequest(a)).status(), 403);
    await text(a, "Excluir conta").click();
    await google(a, emailA, { label: verify, outcome: "exclusao-verificada" });
    await text(a, "Identidade confirmada. Você pode excluir sua conta agora.").waitFor();
    const proof = (await a.context().cookies()).find(({ name }) => name === "ensinamath-google-delete");
    assert.ok(proof?.httpOnly);
    await mobile.context().addCookies([proof]);
    assert.equal((await deleteRequest(mobile)).status(), 403);
    assert.equal((await deleteRequest(a, { ...deleteBody, confirmed: false })).status(), 400);
    const signed = await browserSession(a);
    await a.getByLabel("Confirmo a exclusão da minha conta.").check();
    await button(a, "Excluir minha conta").click();
    await text(a, "Sua conta e o histórico sincronizado foram excluídos.").waitFor();
    const deleted = await stack.admin.query("SELECT (SELECT count(*)::int FROM auth.users WHERE id = $1) AS users, " +
      "(SELECT count(*)::int FROM public.study_answers WHERE owner_id = $1) AS answers", [owner]);
    assert.deepEqual(deleted.rows[0], { users: 0, answers: 0 });
    const residual = await fetch(api + "/rest/v1/study_answers?select=owner_id", {
      headers: { apikey: stack.publicKey, Authorization: "Bearer " + signed.access_token },
    });
    assert.deepEqual(await residual.json(), []);
    assert.equal((await progress(mobile)).profile, undefined);
    log("exclusão com nova autorização Google, prova vinculada à sessão, cascata e isolamento de token residual");
  } finally {
    await browser.close();
    await stop?.();
  }
}
