import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { planCalendar } from "../calendar/planner.mjs";
import { connectQuestionBankLogin } from "./privileges.mjs";

const inspect = "SELECT challenge_admin.inspect_plan($1) AS result";
const reserve = "SELECT challenge_admin.reserve_plan($1) AS result";
const revise = "SELECT challenge_admin.revise_reservation($1, $2, $3) AS result";
const publish = "SELECT challenge_admin.publish_challenge($1) AS result";
const confirm = "SELECT question_editorial.confirm_equivalence($1, $2, 'Ficha de teste', 'Editor de teste') AS result";
const query = async (client, sql, args) => (await client.query(sql, args)).rows[0]?.result;
const planAt = (date, ...versions) => JSON.stringify([{ date, versions }]);
const itemIds = (versions, ...numbers) => numbers.map((number) => versions[number - 1]);

export async function testCalendar(admin, [editorConfig, readerConfig, graderConfig], snapshotPath) {
  const editor = await connectQuestionBankLogin(admin, editorConfig);
  let reader;
  let grader;
  let other;
  try {
    reader = await connectQuestionBankLogin(admin, readerConfig);
    grader = await connectQuestionBankLogin(admin, graderConfig);
    other = await connectQuestionBankLogin(admin, editorConfig);
    if (snapshotPath) await rehearseRealCalendar(admin, editor, reader, grader, snapshotPath);
    const dates = ["2090-06-01", "2090-09-08", "2090-09-09"];
    await admin.query(readFileSync(new URL("./editorial-fixtures.sql", import.meta.url), "utf8"));
    const versionIds = (await admin.query("SELECT md5('version-' || n)::uuid AS id FROM generate_series(1, 9) n ORDER BY n")).rows
      .map(({ id }) => id);
    const first = planAt(dates[0], ...itemIds(versionIds, 1, 2, 3));
    const sameDay = planAt(dates[0], ...itemIds(versionIds, 1, 5, 3));
    const next = (date) => planAt(date, ...itemIds(versionIds, 4, 5, 6));
    assert.equal((await query(editor, inspect, [first])).issues.length, 3);
    for (const id of versionIds) await editor.query("SELECT question_editorial.approve_version($1)", [id]);
    await editor.query("SELECT question_editorial.withdraw_version($1, 'Teste')", [versionIds[8]]);
    assert.ok((await query(editor, inspect, [planAt(dates[0], ...itemIds(versionIds, 1, 2, 9))])).issues
      .some(({ code }) => code === "schedule_requires_approved_version"));
    await editor.query(confirm, ["editorial-1", "editorial-5"]);
    await editor.query(confirm, ["editorial-5", "editorial-3"]);
    await editor.query(confirm, ["editorial-5", "editorial-1"]);
    const inventory = await query(editor, "SELECT challenge_admin.calendar_inventory() AS result");
    assert.equal(inventory.versions.filter(({ id }) => versionIds.includes(id)).length, 8);
    assert.equal(inventory.pairs.length, 2);
    await admin.query("BEGIN");
    try {
      await admin.query(`INSERT INTO challenge_admin.daily_challenges VALUES
        (md5('equivalent-raw')::uuid, DATE '2090-06-01', 'draft')`);
      await assert.rejects(admin.query(`
        INSERT INTO challenge_admin.daily_challenge_items
        SELECT gen_random_uuid(), md5('equivalent-raw')::uuid, id, question_id, difficulty
        FROM question_catalog.question_versions WHERE id = ANY($1::uuid[])`,
      [itemIds(versionIds, 1, 5, 3)]), { message: "schedule_repeats_equivalent_question" });
    } finally {
      await admin.query("ROLLBACK");
    }
    assert.ok((await query(editor, inspect, [sameDay])).issues.some(({ code }) => code === "schedule_repeats_equivalent_question"));
    await assert.rejects(query(editor, reserve, [sameDay]), { code: "23514", message: "calendar_plan_conflicts" });

    const badBulk = JSON.stringify([...JSON.parse(first), { date: "2090-06-02", versions: itemIds(versionIds, 4, 8, 9) }]);
    await assert.rejects(query(editor, reserve, [badBulk]), { code: "23514" });
    await assert.rejects(query(editor, inspect, [JSON.stringify([{ date: dates[0], versions: versionIds.slice(0, 2) }])]),
      { code: "22023", message: "calendar_plan_invalid_composition" });
    const wrongDifficulty = planAt(dates[0], ...itemIds(versionIds, 1, 4, 3));
    assert.ok((await query(editor, inspect, [wrongDifficulty])).issues.some(({ code }) => code === "calendar_wrong_difficulty"));
    assert.deepEqual(await query(editor, inspect, [first]), { issues: [], reservations: [] });
    assert.equal((Date.parse(dates[2]) - Date.parse(dates[0])) / 86_400_000, 100);
    await editor.query("BEGIN");
    let pending;
    let saved;
    try {
      saved = await query(editor, reserve, [first]);
      const writer = await query(editor, "SELECT pg_backend_pid() AS result");
      const contender = await query(other, "SELECT pg_backend_pid() AS result");
      pending = query(other, reserve, [next(dates[1])]).then(() => null, (error) => error);
      let locked = false;
      for (let i = 0; i < 80 && !locked; i++) {
        locked = await query(admin, "SELECT $1::int = ANY(pg_blocking_pids($2)) AS result", [writer, contender]);
        if (!locked) await wait(10);
      }
      assert.ok(locked, "a reserva concorrente deve esperar a trava editorial");
      await editor.query("COMMIT");
      assert.equal((await pending)?.message, "calendar_plan_conflicts");
    } finally {
      await editor.query("ROLLBACK");
      await pending;
    }
    assert.deepEqual(await query(editor, reserve, [first]), saved);
    assert.ok((await query(editor, inspect, [next(dates[0])])).issues.some(({ code }) => code === "calendar_date_occupied"));
    const [initial] = saved.reservations;
    await assert.rejects(query(editor, confirm, ["editorial-1", "editorial-3"]),
      { message: "schedule_repeats_equivalent_question" });
    const { reservations: [following] } = await query(editor, reserve, [next(dates[2])]);
    assert.ok((await query(editor, inspect, [planAt("2090-06-02", ...itemIds(versionIds, 1, 8, 6))])).issues
      .some(({ code }) => code === "schedule_repeats_canonical_question"));
    await assert.rejects(query(editor, revise, [following.id, dates[2], dates[1]]),
      { message: "schedule_repeats_equivalent_question" });
    await assert.rejects(query(editor, revise, [following.id, dates[2], "10000-01-01"]),
      { message: "calendar_requires_draft_reservation" });
    assert.equal((await query(editor, inspect, [next(dates[2])])).reservations[0].id, following.id);
    await query(editor, revise, [following.id, dates[2], "2090-09-10"]);
    await query(editor, revise, [following.id, dates[2], "2090-09-10"]);
    await query(editor, revise, [following.id, "2090-09-10", null]);
    await query(editor, revise, [following.id, "2090-09-10", null]);
    await query(editor, publish, [initial.id]);
    await assert.rejects(query(editor, revise, [initial.id, initial.date, null]), { message: "calendar_requires_draft_reservation" });
    assert.equal((await query(editor, inspect, [first])).reservations[0].status, "published");
    assert.ok((await query(editor, inspect, [next(dates[1])])).issues.some(({ code }) => code === "schedule_repeats_equivalent_question"));
    await assertPublicUnavailable(admin, reader, grader, initial.id);
    await editor.query("SELECT challenge_admin.withdraw_challenge($1, 'Teste de retirada antecipada')", [initial.id]);
    await query(editor, reserve, [next(dates[1])]);
    await admin.query("BEGIN");
    try {
      await admin.query(`CREATE OR REPLACE FUNCTION challenge_admin.logical_date() RETURNS date
        LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ SELECT DATE '2090-06-01' $$`);
      assert.ok((await query(admin, inspect, [next(dates[1])])).issues.some(({ code }) =>
        code === "schedule_repeats_equivalent_question"));
      await admin.query(confirm, ["editorial-7", "editorial-8"]);
    } finally {
      await admin.query("ROLLBACK");
    }
    console.log("Calendário PostgreSQL: inelegibilidade, rollback, equivalência direta, 0/99/100 dias, trava, revisão e publicação verificados.");
  } finally {
    await Promise.all([editor.end(), other?.end(), reader?.end(), grader?.end()]);
  }
}

async function assertPublicUnavailable(admin, reader, grader, challengeId) {
  const { rows: [item] } = await admin.query(`
    SELECT i.id, a.id AS alternative FROM challenge_admin.daily_challenge_items i
    JOIN question_catalog.question_alternatives a USING (version_id) WHERE i.challenge_id = $1 LIMIT 1`, [challengeId]);
  assert.ok(item?.alternative);
  assert.equal(await query(reader, "SELECT challenge_access.read_today() AS result"), null);
  assert.equal(await query(grader, "SELECT challenge_access.grade_item($1, $2) AS result", [item.id, item.alternative]), null);
  for (const client of [reader, grader]) {
    await assert.rejects(query(client, inspect, ["[]"]), { code: "42501" });
    await assert.rejects(query(client, "SELECT * FROM question_grading.question_answers"), { code: "42501" });
  }
}

export async function restoreCalendarCatalog(admin, tables) {
  // Restore the catalog through its normal draft and approval guards in the disposable database.
  const versionsTable = "question_catalog.question_versions";
  const catalogTables = [
    "question_catalog.questions", "question_editorial.content_assets", "question_editorial.supporting_texts",
    versionsTable, "question_catalog.question_alternatives", "question_grading.question_answers",
    "question_editorial.question_sources", "question_editorial.question_version_secondary_topics",
    "question_editorial.question_duplicate_candidates",
  ];
  await admin.query("BEGIN");
  try {
    for (const table of catalogTables) {
      const entries = table === versionsTable
        ? tables[table].map((version) => ({ ...version, status: "draft" })) : tables[table];
      await admin.query(`INSERT INTO ${table} SELECT * FROM jsonb_populate_recordset(NULL::${table}, $1)`,
        [JSON.stringify(entries)]);
    }
    await admin.query("SELECT question_editorial.approve_version(id) FROM question_catalog.question_versions");
    const inventory = await query(admin, "SELECT challenge_admin.calendar_inventory() AS result");
    assert.equal(inventory.versions.length, 300);
    assert.ok(inventory.versions.every(({ issue }) => issue === null));
    assert.equal(new Set(inventory.versions.map(({ root }) => root)).size, 300);
    for (const table of catalogTables) {
      const matches = await query(admin, `
        SELECT NOT EXISTS (
          (SELECT * FROM ${table} EXCEPT ALL SELECT * FROM jsonb_populate_recordset(NULL::${table}, $1))
          UNION ALL
          (SELECT * FROM jsonb_populate_recordset(NULL::${table}, $1) EXCEPT ALL SELECT * FROM ${table})
        ) AS result`, [JSON.stringify(tables[table])]);
      assert.equal(matches, true, "A restauração divergiu da cópia privada em " + table);
    }
    await admin.query("COMMIT");
    return inventory;
  } catch (error) {
    await admin.query("ROLLBACK");
    throw error;
  }
}

async function rehearseRealCalendar(admin, editor, reader, grader, path) {
  const { tables, plan } = JSON.parse(readFileSync(path, "utf8"));
  const inventory = await restoreCalendarCatalog(admin, tables);
  assert.deepEqual(planCalendar(inventory, "2090-01-01", 100), plan);
  const requested = JSON.stringify(plan);
  assert.deepEqual(await query(editor, inspect, [requested]), { issues: [], reservations: [] });
  const report = await query(editor, reserve, [requested]);
  assert.deepEqual(report.issues, []);
  assert.equal(report.reservations.length, 100);
  assert.equal(new Set(report.reservations.flatMap(({ versions }) => versions)).size, 300);
  assert.deepEqual(await query(editor, reserve, [requested]), report);
  assert.deepEqual(await query(editor, inspect, [requested]), report);
  await assertPublicUnavailable(admin, reader, grader, report.reservations[0].id);
  await editor.query("BEGIN");
  try {
    for (const { id } of report.reservations) await query(editor, publish, [id]);
    await editor.query("COMMIT");
  } catch (error) {
    await editor.query("ROLLBACK");
    throw error;
  }
  const published = await query(editor, inspect, [requested]);
  assert.deepEqual(published, { ...report, reservations: report.reservations.map((entry) => ({ ...entry, status: "published" })) });
  await assertPublicUnavailable(admin, reader, grader, report.reservations[0].id);
  const sha256 = createHash("sha256").update(JSON.stringify(plan, null, 2) + "\n").digest("hex");
  console.log(`Ensaio real descartável: 100 reservas reconciliadas, 300 versões e 100 publicações experimentais. SHA-256 ${sha256}.`);
}
