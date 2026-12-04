import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { copyFileSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { planCalendar } from "../calendar/planner.mjs";
import { testDailyChallenge } from "../daily-challenge-e2e.mjs";
import { restoreCalendarCatalog } from "./calendar.mjs";
import { connectQuestionBankLogin } from "./privileges.mjs";

const query = async (client, sql, parameters) => (await client.query(sql, parameters)).rows[0]?.value;

export async function installFrontendDatabase({ cli, assertTarget, root, workdir, adminUrl, migratorUrl }) {
  const directory = join(root, "supabase/migrations");
  const target = join(workdir, "supabase/migrations");
  mkdirSync(target);
  // This frontend rehearsal has no Auth schema; the managed runner covers the full upgrade.
  const files = readdirSync(directory).filter((name) => /^\d{14}_[a-z0-9_]+\.sql$/.test(name)
    && name < "20261203120000_study_answers.sql").sort();
  const ownership = files.indexOf("20261130150500_question_bank_ownership.sql");
  assert.ok(ownership >= 0);
  const apply = async (names, url) => {
    for (const name of names) copyFileSync(join(directory, name), join(target, name));
    await assertTarget();
    const result = cli(["db", "push", "--skip-vault", `--remote=${url}`]);
    const code = /SQLSTATE ([A-Z0-9]{5})/.exec(result.stderr ?? "")?.[1];
    assert.equal(result.status, 0, `Falha ao aplicar migrações no descartável${code ? ` (${code})` : ""}.`);
  };
  await apply(files.slice(0, ownership + 1), adminUrl);
  await apply(files.slice(ownership + 1), migratorUrl);
  console.log(`${files.length} migrações instaladas no descartável do frontend.`);
}

async function startFrontend(root, [reader, grader], hashes) {
  const socket = createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  await new Promise((resolve, reject) => socket.close((error) => error ? reject(error) : resolve()));
  const url = ({ user, password, host, port, database }) =>
    `postgresql://${user}:${encodeURIComponent(password)}@${host}:${port}/${database}`;
  const base = `http://127.0.0.1:${port}`;
  const next = spawn(process.execPath, [join(root, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(port)], {
    cwd: root, windowsHide: true, stdio: "ignore",
    env: { ...process.env, DATABASE_LOCAL_TEST_ID: reader.database.slice("integration_".length, -"_calendar".length),
      DATABASE_READ_URL: url(reader), DATABASE_GRADING_URL: url(grader), DAILY_CHALLENGE_ASSET_HASHES: JSON.stringify(hashes),
      NEXT_TELEMETRY_DISABLED: "1" },
  });
  const exited = once(next, "exit");
  const close = async () => { next.kill(); await exited; };
  try {
    for (let attempt = 0; attempt < 45; attempt++) {
      if (next.exitCode !== null) break;
      const response = await fetch(base, { signal: AbortSignal.timeout(2_000) }).catch(() => null);
      if (response?.ok) return { base, close };
      await wait(200);
    }
    assert.fail("O frontend local não iniciou. Execute o build antes do ensaio.");
  } catch (error) {
    await close();
    throw error;
  }
}

export async function rehearseFrontend({ admin, logins: [editorConfig, readerConfig, graderConfig], snapshot, root }) {
  const { tables } = JSON.parse(readFileSync(snapshot, "utf8"));
  const inventory = await restoreCalendarCatalog(admin, tables);
  const permissions = await query(admin, `SELECT
    has_column_privilege('ensinamath_read_exec', 'question_catalog.subtopics', 'subject_id', 'SELECT')
    AND NOT has_column_privilege('ensinamath_read', 'question_catalog.subtopics', 'subject_id', 'SELECT')
    AND NOT has_column_privilege('ensinamath_grading_exec', 'question_catalog.subtopics', 'subject_id', 'SELECT')
    AND NOT has_schema_privilege('ensinamath_read_exec', 'challenge_access', 'CREATE')
    AND NOT has_function_privilege('anon', 'challenge_access.read_today()', 'EXECUTE') AS value`);
  assert.equal(permissions, true, "A projeção curricular precisa manter os limites dos papéis.");
  const assets = tables["question_editorial.content_assets"].filter(({ permission_status }) => permission_status === "permitted");
  // Keep this real rehearsal anchored to the E101 image and real table and formula examples.
  const figureId = process.env.E2E_E101_ASSET_ID;
  const figures = assets.filter(asset => asset.visibility === "presentation" && asset.mime_type === "image/png"
    && (figureId === undefined || asset.id === figureId));
  assert.equal(figures.length, 1, "Identifique a figura autorizada de E101 em E2E_E101_ASSET_ID.");
  const [figure] = figures;
  const answers = new Map(tables["question_grading.question_answers"].map(answer => [answer.version_id, answer]));
  const alternatives = tables["question_catalog.question_alternatives"];
  const blocks = new Map(tables["question_catalog.question_versions"].map(version => [version.id, [...version.statement]]));
  for (const alternative of alternatives) {
    blocks.get(alternative.version_id).push(...alternative.content);
  }
  const candidates = inventory.versions.filter(({ id, difficulty }) => blocks.get(id).some((block) => {
    if (difficulty === "easy") return block.kind === "image" && block.assetId === figure.id;
    if (difficulty === "medium") return block.kind === "table";
    return block.kind === "math" || (block.kind === "text" && block.text.includes("\\("));
  }));
  const today = await query(admin, "SELECT challenge_admin.logical_date()::text AS value");
  const plan = planCalendar({ ...inventory, versions: candidates }, today, 1);
  const versionSubjects = new Map(tables["question_catalog.question_versions"].map(({ id, subject }) => [id, subject]));
  const editor = await connectQuestionBankLogin(admin, editorConfig);
  let frontend;
  try {
    const requested = JSON.stringify(plan);
    assert.deepEqual(await query(editor, "SELECT challenge_admin.inspect_plan($1) AS value", [requested]), { issues: [], reservations: [] });
    const { reservations: [reservation] } = await query(editor, "SELECT challenge_admin.reserve_plan($1) AS value", [requested]);
    const hashes = Object.fromEntries(assets.map(({ id, sha256 }) => [id, sha256.slice(2)]));
    frontend = await startFrontend(root, [readerConfig, graderConfig], hashes);
    const publishedItems = async (challengeId, versions, checkMarkers = false) => {
      await editor.query("SELECT challenge_admin.publish_challenge($1)", [challengeId]);
      const { rows } = await admin.query(`SELECT i.id, i.version_id, topic.subject_id
        FROM challenge_admin.daily_challenge_items i
        JOIN question_catalog.question_versions v ON v.id = i.version_id
        JOIN question_catalog.subtopics topic ON topic.id = v.primary_subtopic_id
        WHERE i.challenge_id = $1`, [challengeId]);
      const statements = JSON.stringify(versions.flatMap((version) => blocks.get(version)));
      return versions.map((version) => {
        const { id: itemId, subject_id: subjectId } = rows.find(({ version_id }) => version_id === version);
        const answer = answers.get(version);
        const marker = answer.solution.flatMap(({ text }) => text?.match(/[\p{L}\p{M} ]{28,}/gu) ?? [])
          .map((text) => text.trim()).find((text) => text.length >= 20 && !statements.includes(text));
        if (checkMarkers) assert.ok(marker, "A solução precisa de um trecho exclusivo para conferir o payload inicial.");
        const position = alternatives.find(({ version_id, id }) => version_id === version && id === answer.correct_alternative_id).position;
        return { itemId, correctId: answer.correct_alternative_id, correctLabel: "ABCDE"[position - 1],
          subject: versionSubjects.get(version), subjectId, marker };
      });
    };
    const publish = () => publishedItems(reservation.id, plan[0].versions, true);
    const withoutGradingConnection = async (check) => {
      await admin.query("ALTER ROLE ensinamath_grading NOLOGIN");
      try {
        await admin.query("SELECT pg_terminate_backend(pid, 5000) FROM pg_stat_activity WHERE usename = 'ensinamath_grading'");
        await check();
      } finally {
        await admin.query("ALTER ROLE ensinamath_grading LOGIN");
      }
    };
    const nextDay = async (check) => {
      const original = await query(admin, "SELECT pg_get_functiondef('challenge_admin.logical_date_at(timestamptz)'::regprocedure) AS value");
      await admin.query(`CREATE OR REPLACE FUNCTION challenge_admin.logical_date_at(at_time timestamptz) RETURNS date
        LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$ SELECT (at_time AT TIME ZONE 'America/Sao_Paulo')::date + 1 $$`);
      try { await check(); } finally { await admin.query(original); }
    };
    const publishFollowing = async () => {
      const date = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);
      const inventory = await query(editor, "SELECT challenge_admin.calendar_inventory() AS value");
      const plan = planCalendar(inventory, date, 1);
      const { reservations: [reservation] } = await query(editor, "SELECT challenge_admin.reserve_plan($1) AS value", [JSON.stringify(plan)]);
      return { date, items: await publishedItems(reservation.id, plan[0].versions) };
    };
    const invalidReading = async (check) => {
      const original = await query(admin, "SELECT pg_get_functiondef('challenge_access.read_today()'::regprocedure) AS value");
      await admin.query(`CREATE OR REPLACE FUNCTION challenge_access.read_today() RETURNS jsonb
        LANGUAGE sql VOLATILE SECURITY DEFINER AS $$ SELECT '{"fixture_internal_marker":true}'::jsonb $$`);
      try { await check(); } finally { await admin.query(original); }
    };
    const withdraw = () => editor.query("SELECT question_editorial.withdraw_version($1, 'Retirada no ensaio do frontend')", [plan[0].versions[0]]);
    const verifyWhiteboard = async ([easy, medium]) => {
      const whiteboard = spawn(process.execPath, [join(root, "scripts/whiteboard-e2e.mjs")], {
        cwd: root, windowsHide: true, stdio: "inherit", env: { ...process.env, E2E_BASE_URL: frontend.base,
          E2E_EASY_CORRECT: easy.correctLabel, E2E_MEDIUM_INCORRECT: medium.correctLabel === "A" ? "B" : "A" },
      });
      const [code] = await once(whiteboard, "exit");
      assert.equal(code, 0, "A suíte da lousa falhou.");
    };
    await testDailyChallenge({ base: frontend.base, date: today, figure, publish, withdraw, withoutGradingConnection,
      nextDay, publishFollowing, invalidReading, verifyWhiteboard });
  } finally {
    await Promise.all([frontend?.close(), editor.end()]);
  }
}
