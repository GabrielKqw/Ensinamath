import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const id = (label) => createHash("md5").update(label).digest("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.+)$/, "$1-$2-$3-$4-$5");
const quote = (s) => "'" + s.replaceAll("'", "''") + "'";
const itemId = id("rectification-item-1");
const versionId = id("rectification-version-1");
const table = "question_editorial.question_presentation_variants";
const clock = "CREATE OR REPLACE FUNCTION challenge_admin.logical_date_at(at_time timestamptz) RETURNS date " +
  "LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$ SELECT DATE '2090-06-01' $$;";
const text = (value) => ({ kind: "text", text: value });

export function testQuestionPresentation({ execute, postgres }) {
  const onDate = (sql) => "BEGIN;\n" + clock + "\n" + sql + "\nROLLBACK;";
  const reader = "SET LOCAL ROLE ensinamath_read;\nSELECT challenge_access.read_today()::text;";
  const grade = onDate("SET LOCAL ROLE ensinamath_grading;\nSELECT challenge_access.grade_item(" + quote(itemId) + ", 'fixture-1')::text;");
  const snapshot = () => execute("SELECT md5(concat_ws('|', " + [
    "challenge_admin.daily_challenges", "challenge_admin.daily_challenge_items", "question_catalog.question_versions",
    "question_catalog.question_alternatives", "question_grading.question_answers", "public.study_answers",
    "question_editorial.solution_presentation_variants", "question_editorial.item_classification_rectifications",
  ].map((name) => "(SELECT jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text) FROM " + name + " t)").join(",") + "));");
  const read = () => JSON.parse(execute(onDate(reader)));
  const before = read();
  const first = before.items[0];
  assert.equal(first.itemId, itemId);
  const protectedBefore = snapshot();
  const result = execute(grade);
  const original = { statement: first.statement, alternatives: first.alternatives };
  const presentation = { statement: [text("Enunciado sintético"), { kind: "math", latex: "\\frac12" }],
    alternatives: first.alternatives.map((a) => ({ ...a, content: [text(a.content[0].text + " \\(1\\)")] })) };
  const row = { itemId, versionId, original, presentation };
  const digest = (tag) => createHash("sha256").update(tag).digest("hex");
  const call = (tag, rows) => "SELECT question_editorial.apply_question_presentation_variants(decode(" +
    quote(digest(tag)) + ", 'hex'), " + quote(JSON.stringify(rows)) + "::jsonb);";
  const owner = (sql) => "BEGIN; SET LOCAL ROLE ensinamath_owner;\n" + sql + "\nCOMMIT;";
  const reject = (sql, code) => {
    const failed = postgres("\\set VERBOSITY verbose\n" + sql);
    assert.notEqual(failed.status, 0);
    assert.match(failed.stderr, code);
  };

  reject(owner(call("atomic", [row, { ...row, itemId: id("rectification-item-2") }])), /23514/);
  assert.equal(execute("SELECT count(*) FROM " + table), "0");
  assert.equal(execute(owner(call("reading", [row]))), "1");
  assert.equal(execute(owner(call("reading", [row]))), "1");
  reject(owner(call("wrong-hash", [row])), /23514/);
  reject(owner(call("reading", [row, row])), /23514/);
  reject(owner(call("stale", [{ ...row, original: { ...original, statement: [text("Diferente")] } }])), /23514/);
  reject(owner(call("foreign-version", [{ ...row, versionId: id("rectification-version-2") }])), /23514/);
  reject(owner(call("order", [{ ...row, presentation: { ...presentation, alternatives: presentation.alternatives.toReversed() } }])), /23514/);
  reject(owner(call("protected-block", [{ ...row, presentation: {
    ...presentation, statement: [...presentation.statement, { kind: "table", headers: ["A"], rows: [["B"]] }],
  } }])), /23514/);
  reject(owner(call("secret-field", [{ ...row, presentation: { ...presentation, correctAlternativeId: "fixture-1" } }])), /23514/);
  assert.deepEqual(read(), { ...before, items: [{ ...first, ...presentation }, ...before.items.slice(1)] });
  assert.equal(execute(grade), result);
  assert.equal(snapshot(), protectedBefore);

  for (const corrupt of [
    "editorial_sha256=decode(repeat('00',32),'hex')",
    "statement='[{\"kind\":\"invalid\"}]'::jsonb",
    "alternatives=jsonb_set(alternatives,'{0,id}','\"other\"'::jsonb)",
    "statement='[{\"kind\":\"table\",\"headers\":[\"A\"],\"rows\":[[\"B\"]]}]'::jsonb",
  ]) {
    assert.deepEqual(JSON.parse(execute(onDate("UPDATE " + table + " SET " + corrupt + ";\n" + reader))), before);
  }

  for (const role of ["anon", "authenticated", "service_role", "ensinamath_editor", "ensinamath_read",
    "ensinamath_grading", "ensinamath_grading_exec", "ensinamath_ingest"]) {
    reject("SET SESSION AUTHORIZATION " + role + ";\nSELECT * FROM " + table, /42501/);
    reject("SET SESSION AUTHORIZATION " + role + ";\n" + call("direct", [row]), /42501/);
  }
  for (const sql of ["SELECT manifest_sha256 FROM " + table,
    "SELECT solution FROM question_grading.question_answers",
    "SELECT correct_alternative_id FROM question_grading.question_answers",
    "SELECT solution FROM question_editorial.solution_presentation_variants",
    "SELECT challenge_access.grade_item(NULL,NULL)", call("direct", [row])]) {
    reject("SET SESSION AUTHORIZATION ensinamath_read_exec;\n" + sql, /42501/);
  }
  assert.equal(execute("SELECT NOT has_schema_privilege('ensinamath_read_exec','challenge_access','CREATE')"), "t");
  execute(owner("SELECT question_editorial.lock_writes(); DELETE FROM " + table + " WHERE manifest_sha256=decode(" + quote(digest("reading")) + ",'hex');"));
  assert.deepEqual(read(), before);
  assert.equal(snapshot(), protectedBefore);
  console.log("Apresentação de leitura: variante, hash, fallback integral, ordem, blocos protegidos, permissões e histórico.");
}
