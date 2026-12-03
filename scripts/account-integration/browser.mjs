import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { Client } from "pg";
import { api, mailbox, site } from "./stack.mjs";

const emailA = "estudante-a@ensinamath.test";
const emailB = "estudante-b@ensinamath.test";
const password = "Ensino local 18!";
const newPassword = "Ensino local 91!";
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
    UPDATE question_grading.question_answers SET solution = '[{"kind":"text","text":"${solution}"}]';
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

async function emailLink(email, kind) {
  return until(async () => {
    const list = await (await fetch(mailbox + "/api/v1/search?query=" + encodeURIComponent("to:" + email))).json();
    for (const message of list.messages ?? []) {
      const { HTML } = await (await fetch(mailbox + "/api/v1/message/" + message.ID)).json();
      const href = HTML?.match(/href="([^"]+)"/)?.[1]?.replaceAll("&amp;", "&");
      if (href && new URL(href).searchParams.get("type") === kind) return href;
    }
    return null;
  }, "E-mail local não recebido: " + kind);
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
const heading = (page, name) => page.getByRole("heading", { name, exact: true });
const text = (page, value) => page.getByText(value, { exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });
const field = (page, name) => page.getByLabel(name, { exact: true });
const stats = "/api/study-progress";
const progress = async (page) => (await page.request.get(site + stats)).json();
const mutate = (page, payload, origin = site) => page.request.post(site + stats,
  { headers: { Origin: origin, "Content-Type": "application/json" }, data: payload });
const access = (key) => createClient(api, key, { auth: { persistSession: false, autoRefreshToken: false } });

async function register(page, email) {
  await page.goto(site + "/conta");
  await button(page, "Criar conta").click();
  await field(page, "E-mail").fill(email);
  await page.locator('input[name="password"]').fill(password);
  await button(page, "Criar conta").click();
  await text(page, "Se o endereço puder receber essa solicitação, enviaremos um link por e-mail.").waitFor();
  const url = await emailLink(email, "email");
  await page.goto(url + "&next=https://example.invalid");
  assert.equal(new URL(page.url()).origin, site);
  assert.ok([null, "confirmado"].includes(new URL(page.url()).searchParams.get("estado")),
    "O callback precisa aceitar o token emitido pelo Auth local.");
  await heading(page, "Sua conta").waitFor();
  return url;
}

async function login(page, email, secret = password) {
  await page.goto(site + "/conta");
  await field(page, "E-mail").fill(email);
  await field(page, "Senha").fill(secret);
  await button(page, "Entrar").click();
  await heading(page, "Sua conta").waitFor();
}

async function grade(page, index) {
  await page.getByRole("radio").nth(index).click();
  await button(page, "Confirmar resposta").click();
  await text(page, "Ver resolução comentada").click();
  await text(page, solution).waitFor();
}

export async function testBrowser(stack) {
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
      ["/api/account", { action: "register", email: "desativado@ensinamath.test", password }],
      ["/api/account", { action: "login", email: emailA, password }],
      [stats, { action: "import", confirmed: true, answers: [] }],
    ]) {
      const response = await a.request.post(site + path, { headers: { Origin: site }, data });
      assert.equal(response.status(), 503);
      assert.equal((await response.json()).status, "disabled");
    }
    assert.equal((await a.request.get(site + "/auth/confirm", { maxRedirects: 0 })).status(), 503);
    assert.equal((await a.request.head(site + "/auth/confirm")).status(), 503);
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
    const b = await browser.newPage();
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
    const confirmUrl = await register(a, emailA);
    const original = await progress(a);
    const owner = original.profile.id;
    assert.equal(original.answers.length, 0);
    assert.equal((await a.request.get(site + stats)).headers()["cache-control"], "private, no-store");
    assert.equal((await a.request.get(confirmUrl, { maxRedirects: 0 })).headers().location, site + "/conta?estado=link-invalido");
    assert.equal(await button(a, "Importar histórico").isEnabled(), false);
    await a.getByLabel("Quero associar esse histórico à minha conta.").check();
    const [importResponse] = await Promise.all([
      a.waitForResponse((response) => response.url() === site + stats && response.request().method() === "POST"),
      button(a, "Importar histórico").click(),
    ]);
    assert.equal(importResponse.status(), 200, "O histórico anônimo deve ser aceito na conta.");
    await text(a, "Histórico do navegador importado.").waitFor();
    const imported = (await progress(a)).answers[0];
    assert.equal(imported.correct, false);
    assert.equal(imported.origin, "imported");
    assert.ok(imported.subject?.id && imported.elapsedMs !== null);
    const { itemId, challengeId, date, alternativeId, elapsedMs } = imported;
    const entry = { itemId, challengeId, date, alternativeId, elapsedMs, correct: true };
    const form = { action: "import", confirmed: true, expected: owner, answers: [entry] };
    assert.equal((await mutate(a, { ...form, confirmed: false })).status(), 400);
    assert.equal((await mutate(a, { ...form, answers: [{ ...entry, owner_id: owner }] })).status(), 400);
    assert.equal((await mutate(a, { ...form, answers: [{ ...entry, itemId: items[0].itemId }] })).status(), 422);
    assert.equal((await mutate(a, form, "https://example.invalid")).status(), 400);
    const future = items.at(-1);
    assert.equal((await mutate(a, { ...form, answers: [{ ...entry,
      itemId: future.itemId, challengeId: future.challengeId, date: future.date }] })).status(), 422);
    assert.equal((await mutate(a, form)).status(), 200);
    assert.equal((await progress(a)).answers[0].correct, false);
    log("cadastro, confirmação por e-mail, importação explícita, validação e idempotência");

    await login(mobile, emailA);
    await mobile.goto(site);
    await text(mobile, solution).waitFor({ state: "attached" });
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
    log("recuperação em dois contextos, concorrência e uma única resposta por item");

    await link(a, "Difícil").click();
    await a.route("**" + stats, (route) => route.abort());
    await grade(a, 0);
    assert.equal((await progress(mobile)).answers.length, 2);
    await a.unroute("**" + stats);
    await a.evaluate(() => window.dispatchEvent(new Event("online")));
    await until(async () => (await progress(mobile)).answers?.length === 3, "A fila deve recuperar após reconexão.");
    log("correção durante falha de sincronização e recuperação da fila");

    await register(b, emailB);
    assert.equal((await progress(b)).answers.length, 0);
    assert.equal((await mutate(b, form)).status(), 401);
    const direct = access(stack.publicKey);
    assert.equal((await direct.auth.signInWithPassword({ email: emailB, password })).error, null);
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
    await desktop.clearCookies({ name: /^ensinamath-auth(?:\.|$)/ });
    await a.unroute("**" + stats, offline);
    await logoutTab.unroute("**" + stats, offline);
    await logoutTab.goto(site + "/conta");
    await text(logoutTab, "Sua sessão expirou. Entre na mesma conta para retomar a sincronização.").waitFor();
    assert.ok(await a.evaluate(() => Object.keys(localStorage).some((key) => key.includes(":pending:"))));
    await button(logoutTab, "Trocar de conta").click();
    await text(logoutTab, "As respostas pendentes serão perdidas se você sair agora.").waitFor();
    await button(logoutTab, "Cancelar saída").click();
    await field(logoutTab, "E-mail").fill(emailA);
    await field(logoutTab, "Senha").fill(password);
    await button(logoutTab, "Entrar").click();
    await text(logoutTab, "Encerre a sessão anterior nesta página antes de entrar em outra conta.").waitFor();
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
    await a.goto(site + "/conta");
    await heading(a, "Entrar").waitFor();
    await button(a, "Esqueci a senha").click();
    await field(a, "E-mail").fill(emailA);
    await button(a, "Enviar link de recuperação").click();
    await text(a, "Se o endereço puder receber essa solicitação, enviaremos um link por e-mail.").waitFor();
    await a.goto(await emailLink(emailA, "recovery"));
    await heading(a, "Redefinir senha").waitFor();
    await a.locator('input[name="password"]').fill(newPassword);
    await button(a, "Salvar nova senha").click();
    await text(a, "Senha atualizada.").waitFor();
    assert.ok((await access(stack.publicKey).auth.signInWithPassword({ email: emailA, password })).error);
    log("logout entre abas, descarte da correção atrasada, troca de conta, recuperação e redefinição");

    await heading(a, "Sua conta").waitFor();
    const oldCookie = (await a.context().cookies()).find(({ name }) => name === "ensinamath-auth");
    assert.ok(oldCookie?.httpOnly);
    await wait(21_000);
    assert.equal((await progress(a)).profile.id, owner);
    assert.notEqual((await a.context().cookies()).find(({ name }) => name === oldCookie.name)?.value, oldCookie.value);
    log("expiração e renovação por cookie HttpOnly");

    if (shots) {
      await mobile.goto(site + "/conta");
      if (!(await progress(mobile)).profile) await login(mobile, emailA, newPassword);
      else await heading(mobile, "Sua conta").waitFor();
      for (const [name, page] of [["desktop", a], ["mobile", mobile]]) {
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
        await page.screenshot({ path: shots + "/" + name + ".png" });
      }
    }
    const signed = await access(stack.publicKey).auth.signInWithPassword({ email: emailA, password: newPassword });
    assert.ok(signed.data.session?.access_token);
    await text(a, "Excluir conta").click();
    await field(a, "Senha atual").fill(newPassword);
    await a.getByLabel("Confirmo a exclusão da minha conta.").check();
    await button(a, "Excluir minha conta").click();
    await text(a, "Sua conta e o histórico sincronizado foram excluídos.").waitFor();
    const deleted = await stack.admin.query("SELECT (SELECT count(*)::int FROM auth.users WHERE id = $1) AS users, " +
      "(SELECT count(*)::int FROM public.study_answers WHERE owner_id = $1) AS answers", [owner]);
    assert.deepEqual(deleted.rows[0], { users: 0, answers: 0 });
    const residual = await fetch(api + "/rest/v1/study_answers?select=owner_id", {
      headers: { apikey: stack.publicKey, Authorization: "Bearer " + signed.data.session.access_token },
    });
    assert.deepEqual(await residual.json(), []);
    assert.equal((await progress(mobile)).profile, undefined);
    log("exclusão com senha, remoção em cascata e isolamento de token residual");
  } finally {
    await browser.close();
    await stop?.();
  }
}
