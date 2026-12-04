import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { summarizeProgress } from "../../src/features/daily-challenge/student-progress.ts";

const uuid = (label) => createHash("md5").update(label).digest("hex")
  .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
const itemId = (n) => uuid("rectification-item-" + n);
const challengeId = (day) => uuid("rectification-day-" + day);
const learnerId = uuid("rectification-learner");
const originalSubject = "Geometria plana";
const revisedSubject = "Geometria analítica";
const originalText = "Resolução sintética original";
const revisedText = "Resolução sintética retificada";
const revisedTopic = "analytic_cartesian_transformations";
const checkRole = (role, sql) => "SET SESSION AUTHORIZATION " + role + ";\n" + sql;
const quote = (value) => "'" + value.replaceAll("'", "''") + "'";
const testDate = (offset) => new Date(Date.UTC(2090, 5, 1 + offset)).toISOString().slice(0, 10);
const itemDate = (n) => testDate(Math.floor((n - 1) / 3));

function call(batch, changes, evidence = "Evidência computacional sintética") {
  return "SELECT question_editorial.apply_item_rectifications(" + quote(uuid(batch)) + ", " +
    quote(JSON.stringify(changes)) + "::jsonb, " + quote(evidence) + ");";
}

function classification(n, revision, primary = revisedTopic, secondaries = []) {
  return { itemId: itemId(n), kind: "classification", expectedRevision: revision, effectiveDate: itemDate(n),
    primarySubtopicId: primary, secondarySubtopicIds: secondaries };
}

function solution(n, revision, blockIndex = 0, text = revisedText) {
  return { itemId: itemId(n), kind: "solution", expectedRevision: revision, effectiveDate: itemDate(n), blockIndex, text };
}

function record(n, correct, account = learnerId) {
  const date = itemDate(n);
  const entry = { itemId: itemId(n), challengeId: challengeId(Math.floor((n - 1) / 3)), date,
    alternativeId: correct ? "fixture-1" : "fixture-2", correct, elapsedMs: 8000 };
  return "SELECT challenge_access.record_study_answers(" + quote(account) + ", " +
    quote(JSON.stringify([entry])) + "::jsonb, 'server');";
}

const officialDate = (body) => "CREATE OR REPLACE FUNCTION challenge_admin.logical_date_at(at_time timestamptz) " +
  "RETURNS date LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$ " + body + " $$;";

function asOf(execute, day, role, sql, keep = false) {
  return execute("BEGIN;\n" + officialDate("SELECT DATE " + quote(testDate(day))) +
    "\nSET LOCAL ROLE " + role + ";\n" + sql + (keep
      ? "\nRESET ROLE;\n" + officialDate("SELECT (at_time AT TIME ZONE 'America/Sao_Paulo')::date") + "\nCOMMIT;"
      : "\nROLLBACK;"));
}

export function saveHistoricAnswer(execute) {
  assert.equal(asOf(execute, 0, "ensinamath_grading", record(1, true), true), "t");
  return execute("SELECT to_jsonb(s)::text FROM public.study_answers s WHERE item_id = " + quote(itemId(1)));
}

const preservedTables = [
  "challenge_admin.daily_challenges", "challenge_admin.daily_challenge_items", "question_catalog.questions",
  "question_catalog.question_versions", "question_catalog.question_alternatives", "question_grading.question_answers",
  "question_editorial.question_sources", "question_editorial.question_version_secondary_topics",
];

export function publishedSnapshot(execute) {
  assert.equal(execute("SELECT count(*) FROM challenge_admin.daily_challenges WHERE status = 'published'"), "100");
  assert.equal(execute("SELECT count(*) FROM challenge_admin.daily_challenge_items"), "300");
  return preservedTables.map(table => execute(
    "SELECT md5(coalesce(jsonb_agg(row ORDER BY row::text)::text, '')) FROM (SELECT to_jsonb(t) AS row FROM " + table + " t) s"));
}

export function assertTaxonomy(execute, vocabulary) {
  const actual = JSON.parse(execute(
    "SELECT jsonb_agg(jsonb_build_array(s.id,s.label,t.id,t.label,t.deactivated_at) ORDER BY s.id,t.id) " +
    "FROM question_catalog.subjects s JOIN question_catalog.subtopics t ON t.subject_id = s.id"));
  const expected = vocabulary.flatMap(({ id, label, subtopics }) => subtopics.map(
    (topic) => [id, label, topic.id, topic.label, null]));
  const order = (a, b) => (a[0] + "/" + a[2]).localeCompare(b[0] + "/" + b[2], "en");
  assert.deepEqual(actual.sort(order), expected.sort(order));
  assert.equal(execute("SELECT count(*) FROM question_catalog.subjects WHERE deactivated_at IS NULL"), "17");
}

export async function testItemRectifications({ execute, postgres, openPostgres, baseline, historical }) {
  const write = (batch, changes, evidence) => execute(checkRole("ensinamath_editor", call(batch, changes, evidence)));
  const reject = (sql, expected = /23514/) => {
    const result = postgres("\\set VERBOSITY verbose\n" + sql);
    assert.notEqual(result.status, 0, "A operação deveria falhar");
    assert.match(result.stderr, expected);
  };
  const rejectBatch = (batch, changes, expected) => reject(checkRole("ensinamath_editor", call(batch, changes)), expected);
  const classificationTable = "question_editorial.item_classification_rectifications";
  const solutionTable = "question_editorial.item_solution_rectifications";
  const tally = () => execute("SELECT (SELECT count(*) FROM " + classificationTable + ") || '|' || " +
    "(SELECT count(*) FROM " + solutionTable + ")");
  const gradeSql = (n, option = "fixture-1") => "SELECT challenge_access.grade_item(" +
    quote(itemId(n)) + ", " + quote(option) + ")::text;";
  const grade = (n, option) => JSON.parse(asOf(execute, Math.floor((n - 1) / 3), "ensinamath_grading", gradeSql(n, option)));
  const readToday = (day) => JSON.parse(asOf(execute, day, "ensinamath_read", "SELECT challenge_access.read_today()::text;"));

  assert.deepEqual(publishedSnapshot(execute), baseline);
  assert.equal(tally(), "0|0");
  assert.equal(execute(`SET SESSION AUTHORIZATION ensinamath_migrator;
    BEGIN READ ONLY;
    SET LOCAL ROLE ensinamath_owner;
    SELECT current_setting('transaction_read_only') || '|' || count(*)
      FROM question_editorial.item_rectification_batches;
    ROLLBACK;`), "on|0");
  assert.equal(readToday(0).items[0].subject, originalSubject);
  assert.equal(grade(1).solution[0].text, originalText);
  assert.equal(asOf(execute, 0, "ensinamath_grading", gradeSql(4)), "");
  assert.equal(asOf(execute, 1, "ensinamath_grading", gradeSql(4, "invalid")), "");

  for (const role of ["ensinamath_read", "ensinamath_grading", "ensinamath_ingest", "anon", "authenticated", "service_role"]) {
    reject(checkRole(role, call("acl-batch", [classification(4, 0)])), /42501/);
    reject(checkRole(role, "SELECT * FROM " + solutionTable), /42501/);
    reject(checkRole(role, "SELECT * FROM " + classificationTable), /42501/);
  }
  reject(checkRole("ensinamath_editor", "UPDATE " + classificationTable + " SET subject = 'Teste'"), /42501/);
  reject(checkRole("ensinamath_editor", "SELECT * FROM " + solutionTable), /42501/);
  reject(checkRole("ensinamath_editor", "SELECT * FROM question_editorial.item_rectification_batches"), /42501/);
  reject(checkRole("ensinamath_read", gradeSql(4)), /42501/);
  reject(checkRole("ensinamath_grading", "SELECT challenge_access.read_today()"), /42501/);
  reject(checkRole("ensinamath_read_exec", "SELECT solution FROM " + solutionTable), /42501/);
  reject(checkRole("ensinamath_grading_exec", "SELECT subject_id FROM " + classificationTable), /42501/);
  assert.equal(execute("SELECT has_function_privilege('ensinamath_read', 'challenge_access.read_today()', 'EXECUTE') " +
    "AND has_function_privilege('ensinamath_grading', 'challenge_access.grade_item(uuid,text)', 'EXECUTE')"), "t");

  rejectBatch("bad-date", [{ ...classification(4, 0), effectiveDate: itemDate(1) }]);
  rejectBatch("extra-key", [{ ...solution(4, 0), correctAlternativeId: "fixture-2" }]);
  rejectBatch("wrong-topic", [classification(4, 0, "unrecognized_topic")]);
  rejectBatch("repeated-topic", [classification(4, 0, revisedTopic, [revisedTopic])]);
  rejectBatch("wrong-block", [solution(4, 0, 1)]);
  rejectBatch("empty-text", [solution(4, 0, 0, "    ")]);
  rejectBatch("bad-target", [{ ...classification(4, 0), itemId: uuid("unknown-item") }]);
  rejectBatch("duplicate-target", [classification(4, 0), classification(4, 1)]);
  rejectBatch("atomic-batch", [classification(4, 0), solution(4, 0, 1)]);
  assert.equal(tally(), "0|0");
  assert.equal(write("atomic-batch", [classification(4, 0), solution(4, 0)]), "t");
  const initial = [classification(5, 0), classification(6, 0), classification(7, 0), solution(7, 0)];
  assert.equal(write("initial-batch", initial), "t");
  assert.equal(write("initial-batch", initial), "t");
  rejectBatch("initial-batch", [classification(8, 0)]);
  reject(checkRole("ensinamath_editor", call("initial-batch", initial, "Evidência diferente")), /23514/);
  assert.equal(tally(), "4|2");

  assert.equal(write("reverse", [classification(7, 1, null), solution(7, 1, null, null)]), "t");
  assert.equal(execute("SELECT max(revision_no) FROM " + classificationTable + " WHERE item_id = " + quote(itemId(7))), "2");
  assert.equal(execute("SELECT max(revision_no) FROM " + solutionTable + " WHERE item_id = " + quote(itemId(7))), "2");
  reject("UPDATE " + solutionTable + " SET solution = NULL WHERE item_id = " + quote(itemId(7)));
  reject("DELETE FROM " + classificationTable + " WHERE item_id = " + quote(itemId(7)));

  // One writer waits behind an uncommitted competing revision for the same expected revision.
  const connectEditor = (name) => "\\set VERBOSITY verbose\nSET application_name = " + quote(name) +
    ";\nSET statement_timeout = '15s';\nSET SESSION AUTHORIZATION ensinamath_editor;\n";
  const writer = openPostgres();
  let contender;
  try {
    writer.input.write(connectEditor("rectification-fixture-first") + "BEGIN;\n" +
      call("race-first", [classification(4, 1, revisedTopic, ["areas_and_perimeters"])]) + "\n");
    const awaitActivity = async (sql, description) => {
      for (let attempt = 0; attempt < 50; attempt++) {
        if (execute(sql) === "t") return;
        await wait(50);
      }
      assert.fail(description);
    };
    await awaitActivity("SELECT EXISTS (SELECT FROM pg_stat_activity WHERE application_name = 'rectification-fixture-first' " +
      "AND state = 'idle in transaction' AND query LIKE '%apply_item_rectifications%')",
    "A primeira sessão não chegou à revisão ainda não confirmada.");
    contender = openPostgres();
    contender.input.end(connectEditor("rectification-fixture-second") +
      call("race-second", [classification(4, 1)]));
    await awaitActivity("SELECT EXISTS (SELECT FROM pg_stat_activity a, pg_stat_activity b " +
      "WHERE a.application_name = 'rectification-fixture-first' AND b.application_name = 'rectification-fixture-second' " +
      "AND a.pid = ANY(pg_blocking_pids(b.pid)))", "A segunda sessão não esperou a trava editorial.");
    writer.input.end("COMMIT;\n");
    assert.equal((await writer.finished).status, 0);
    const blocked = await contender.finished;
    assert.notEqual(blocked.status, 0);
    assert.match(blocked.stderr, /40001/);
  } finally {
    if (!writer.input.writableEnded) writer.input.end("ROLLBACK;\n");
    await Promise.all([writer.finished, contender?.finished]);
  }

  const today = readToday(1);
  assert.equal(today.date, testDate(1));
  assert.deepEqual(today.items.map(item => [item.itemId, item.subjectId, item.subject, item.subtopic]), [4, 5, 6].map(
    n => [itemId(n), "analytic_geometry", revisedSubject, "Transformações no plano cartesiano"]));
  for (const secret of ["correctAlternativeId", originalText, revisedText, "solution"]) {
    assert.ok(!JSON.stringify(today).includes(secret));
  }
  const corrected = grade(4, "fixture-2");
  assert.equal(corrected.correct, false);
  assert.equal(corrected.correctAlternativeId, "fixture-1");
  assert.deepEqual(corrected.solution, [{ kind: "text", text: revisedText }, { kind: "math", latex: "1+1=2" }]);
  assert.equal(grade(4).correct, true);
  assert.equal(readToday(2).items[0].subject, originalSubject);
  assert.equal(grade(7).solution[0].text, originalText);

  const fixedClock = officialDate("SELECT DATE " + quote(testDate(1)));
  const applyAgainstOpenDay = "BEGIN;\n" + fixedClock + "\nSET LOCAL SESSION AUTHORIZATION ensinamath_editor;\n";
  assert.equal(execute(applyAgainstOpenDay + call("atomic-batch", [classification(4, 0), solution(4, 0)]) + "\nROLLBACK;"), "t");
  reject(applyAgainstOpenDay + call("same-day-write", [classification(4, 2)]));
  reject(applyAgainstOpenDay + call("previous-day-write", [solution(1, 0)]));
  const beforeCutoff = tally();
  reject(`BEGIN;
    ${officialDate("SELECT current_setting('ensinamath.rectification_test_date')::date")}
    SET LOCAL ensinamath.rectification_test_date = '2090-06-01';
    SET LOCAL SESSION AUTHORIZATION ensinamath_editor;
    ${call("cross-midnight", [classification(8, 0)])}
    SET LOCAL ensinamath.rectification_test_date = '2090-06-03';
    COMMIT;`);
  assert.equal(tally(), beforeCutoff);

  // PostgreSQL permits the editor to drain the deferred trigger queue before the date changes.
  // The production runner therefore uses one bounded autocommit statement.
  assert.equal(execute(`BEGIN;
    ${officialDate("SELECT current_setting('ensinamath.rectification_test_date')::date")}
    SET LOCAL ensinamath.rectification_test_date = '2090-06-01';
    SET LOCAL SESSION AUTHORIZATION ensinamath_editor;
    ${call("early-constraints", [classification(8, 0)])}
    SET CONSTRAINTS ALL IMMEDIATE;
    SET LOCAL ensinamath.rectification_test_date = '2090-06-03';
    COMMIT;
    ${officialDate("SELECT (at_time AT TIME ZONE 'America/Sao_Paulo')::date")}`), "t");
  assert.equal(execute("SELECT count(*) FROM " + classificationTable + " WHERE item_id = " + quote(itemId(8))), "1");

  const lateImport = record(1, true, uuid("historical-rectification-learner"));
  for (const sql of [record(4, false), record(5, false), record(6, true), record(4, true), lateImport]) {
    assert.equal(asOf(execute, 1, "ensinamath_grading", sql, true), "t");
  }
  assert.equal(execute("SELECT to_jsonb(s)::text FROM public.study_answers s WHERE item_id = " + quote(itemId(1)) +
    " AND owner_id = " + quote(learnerId)), historical);
  assert.equal(execute("SELECT subject_label FROM public.study_answers WHERE owner_id = " +
    quote(uuid("historical-rectification-learner"))), originalSubject);
  assert.equal(execute(`BEGIN;
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT ${quote(learnerId)}::uuid $$;
    SET LOCAL ROLE authenticated;
    SELECT count(*) FROM public.study_answers;
    ROLLBACK;`), "4");

  const answers = JSON.parse(execute(
    "SELECT jsonb_agg(jsonb_build_object('date', challenge_date, 'challengeId', challenge_id, 'itemId', item_id, " +
    "'difficulty', difficulty, 'alternativeId', alternative_id, 'elapsedMs', elapsed_ms, " +
    "'subject', jsonb_build_object('id', subject_id, 'label', subject_label), 'result', jsonb_build_object('correct',correct))) " +
    "FROM public.study_answers WHERE owner_id = " + quote(learnerId)));
  const summary = summarizeProgress(answers, testDate(1));
  assert.equal(summary.total, 4);
  assert.equal(summary.correct, 2);
  assert.deepEqual(summary.bySubject, [
    { key: "analytic_geometry", label: revisedSubject, total: 3, correct: 1, review: true },
    { key: "plane_geometry", label: originalSubject, total: 1, correct: 1, review: false },
  ]);
  assert.deepEqual(publishedSnapshot(execute), baseline);
  console.log("Retificações descartáveis: 100 desafios e 300 itens intactos, concorrência, lote atômico, reexecução, reversão, vigência, ACLs, correção e progresso.");
}

export function testSolutionPresentation({ execute, postgres, baseline }) {
  const asOwner = (query) => "BEGIN; SET LOCAL ROLE ensinamath_owner;\n" + query + "\nCOMMIT;";
  const versionId = (n) => uuid("rectification-version-" + n);
  const original = [{ kind: "text", text: originalText }, { kind: "math", latex: "1+1=2" }];
  const blocks = [{ kind: "text", text: originalText }, { kind: "math", latex: "\\begin{aligned}1+1&=2\\end{aligned}" },
    { kind: "text", text: " " + originalText + "." }];
  const row = (n, effectiveSolution = original, presentation = blocks) => ({
    itemId: itemId(n), versionId: versionId(n), effectiveSolution, solution: presentation,
  });
  const manifest = (name) => createHash("sha256").update(name).digest("hex");
  const callVariants = (name, rows) => "SELECT question_editorial.apply_solution_presentation_variants(" +
    "decode('" + manifest(name) + "', 'hex')," + quote(JSON.stringify(rows)) + "::jsonb);";
  const gradeSql = (n, alt = "fixture-1") => "SELECT challenge_access.grade_item(" + quote(itemId(n)) + ", " + quote(alt) + ")::text;";
  const grade = (n, alt) => JSON.parse(asOf(execute, Math.floor((n - 1) / 3), "ensinamath_grading", gradeSql(n, alt)));
  const table = "question_editorial.solution_presentation_variants";
  const studies = () => execute("SELECT sha256(convert_to(jsonb_agg(to_jsonb(s) ORDER BY owner_id,item_id)::text,'UTF8')) FROM public.study_answers s;");
  const studyBefore = studies();
  const revisions = () => execute("SELECT md5(jsonb_agg(to_jsonb(r) ORDER BY item_id,revision_no)::text) FROM question_editorial.item_solution_rectifications r;");
  const revisionsBefore = revisions();
  const rejected = (query, code) => {
    const result = postgres("\\set VERBOSITY verbose\n" + query);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, code);
  };

  assert.equal(execute(asOwner(callVariants("first", [row(1), row(5)]))), "2");
  assert.equal(execute(asOwner(callVariants("first", [row(1), row(5)]))), "2");
  rejected(asOwner(callVariants("first", [row(1)])), /23514/);
  rejected(asOwner(callVariants("first", [row(1), row(5), row(2)])), /23514/);
  rejected(asOwner(callVariants("first", [row(1), { ...row(1), itemId: "{" + itemId(1) + "}" }])), /23514/);
  rejected(asOwner(callVariants("other", [row(1)])), /23514/);
  rejected(asOwner(callVariants("duplicate", [row(2), row(2)])), /23514/);
  rejected(asOwner(callVariants("wrong-version", [{ ...row(2), versionId: versionId(3) }])), /23514/);
  rejected(asOwner(callVariants("atomic", [row(2), row(4)])), /23514/);
  rejected(asOwner(callVariants("bad-block", [row(2, original, [{ kind: "unknown" }])])), /23514/);
  rejected(asOwner(callVariants("changed-table", [row(2, original, [...blocks, { kind: "table", headers: ["A"], rows: [["1"]] }])])), /23514/);
  assert.equal(execute("SELECT count(*) FROM " + table), "2");
  assert.equal(execute("SELECT count(*) FROM " + table +
    " WHERE octet_length(manifest_sha256)=32 AND editorial_sha256=sha256(convert_to(" +
    quote(JSON.stringify(original)) + "::jsonb::text,'UTF8'));"), "2");

  assert.deepEqual(grade(1), { correct: true, correctAlternativeId: "fixture-1", solution: blocks });
  assert.deepEqual(grade(2).solution, original);
  for (const corrupted of [[{ kind: "unknown" }], [...blocks, { kind: "table", headers: ["A"], rows: [["1"]] }]]) {
    const recovered = asOf(execute, 0, "ensinamath_owner", "UPDATE " + table + " SET solution = " +
      quote(JSON.stringify(corrupted)) + "::jsonb WHERE item_id = " + quote(itemId(1)) + ";\n" +
      "SET LOCAL ROLE ensinamath_grading;\n" + gradeSql(1));
    assert.deepEqual(JSON.parse(recovered).solution, original);
  }
  assert.equal(asOf(execute, 1, "ensinamath_grading", gradeSql(1)), "");
  assert.equal(asOf(execute, 0, "ensinamath_grading", gradeSql(1, "invalid")), "");
  const today = asOf(execute, 0, "ensinamath_read", "SELECT challenge_access.read_today()::text;");
  for (const value of [originalText, "correctAlternativeId", "solution"]) assert.ok(!today.includes(value));
  for (const role of ["ensinamath_read", "ensinamath_grading", "ensinamath_editor", "ensinamath_ingest",
    "ensinamath_read_exec", "anon", "authenticated", "service_role", "ensinamath_migrator"]) {
    rejected(checkRole(role, "SELECT * FROM " + table), /42501/);
    rejected(checkRole(role, callVariants("unauthorized", [row(2)])), /42501/);
  }
  rejected(checkRole("ensinamath_grading_exec", "SELECT manifest_sha256 FROM " + table), /42501/);
  rejected(checkRole("ensinamath_grading_exec", callVariants("unauthorized", [row(2)])), /42501/);

  const futureFix = [{ ...original[0], text: revisedText }, original[1]];
  assert.equal(execute(checkRole("ensinamath_editor", call("presentation-rectify", [solution(5, 0)]))), "t");
  assert.deepEqual(grade(5, "fixture-2"), { correct: false, correctAlternativeId: "fixture-1", solution: futureFix });
  const correctedBlocks = [{ ...blocks[0], text: revisedText }, blocks[1]];
  assert.equal(execute(asOwner(callVariants("corrected", [row(5, futureFix, correctedBlocks)]))), "1");
  assert.deepEqual(grade(5).solution, correctedBlocks);
  assert.equal(execute(checkRole("ensinamath_editor", call("presentation-restore", [solution(5, 1, null, null)]))), "t");
  assert.deepEqual(grade(5).solution, blocks);
  assert.equal(execute("SELECT count(*) FROM " + table), "3");
  assert.equal(execute(asOwner("WITH removed AS (DELETE FROM " + table + " WHERE manifest_sha256=decode('" +
    manifest("first") + "','hex') RETURNING 1) SELECT count(*) FROM removed;")), "2");
  assert.deepEqual(grade(1).solution, original);
  assert.deepEqual(publishedSnapshot(execute), baseline);
  assert.equal(studies(), studyBefore);
  assert.notEqual(revisions(), revisionsBefore);

  const futureDate = "2092-06-01";
  const laterId = uuid("presentation-later");
  const reused = execute("BEGIN;\n" + officialDate("SELECT DATE '2090-06-01'") +
    "\nSET LOCAL ROLE ensinamath_editor;\nSELECT challenge_admin.reserve_plan(" +
    quote(JSON.stringify([{ date: futureDate, versions: [1, 2, 3].map(versionId) }])) + "::jsonb)::text;\nCOMMIT;");
  const planned = JSON.parse(reused);
  assert.deepEqual(planned.issues, []);
  const [future] = planned.reservations;
  execute(checkRole("ensinamath_editor", "SELECT challenge_admin.publish_challenge(" + quote(future.id) + ");"));
  const item = execute("SELECT id::text FROM challenge_admin.daily_challenge_items WHERE challenge_id = " +
    quote(future.id) + " AND version_id = " + quote(versionId(1)));
  assert.notEqual(item, itemId(1));
  const laterGrade = () => JSON.parse(execute("BEGIN;\n" + officialDate("SELECT DATE " + quote(futureDate)) +
    "\nSET LOCAL ROLE ensinamath_grading;\nSELECT challenge_access.grade_item(" + quote(item) +
    ", 'fixture-1')::text;\nROLLBACK;"));
  assert.deepEqual(laterGrade().solution, original);
  assert.equal(execute(asOwner(callVariants(laterId, [{ ...row(1), itemId: item }]))), "1");
  assert.deepEqual(laterGrade().solution, blocks);
  console.log("Variantes descartáveis: escopo e SHA-256, precedência, fallback, ACL, lote atômico, reexecução, reversão e reutilização.");
}
