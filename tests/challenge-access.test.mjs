import assert from "node:assert/strict";
import test, { before } from "node:test";
import { loadChallengeAccessForNode } from "../scripts/db-integration/challenge-access-runtime.mjs";
import { DatabaseError } from "../src/lib/database/errors.ts";

const challengeId = "00000000-0000-0000-0000-000000000009";
const itemId = "abcdefab-cdef-0000-0000-abcdefabcdef";
const alternativeId = "  Opção A\u0301 😀  ";
const content = [{ kind: "text", text: "Exemplo" }];
const image = {
  kind: "image", assetId: "00000000-0000-0000-0000-000000000007", alt: "Diagrama", caption: "Figura 1",
  resource: { mimeType: "image/png", width: 320, height: 180, sourceLabel: "Crédito",
    sourceUrl: "urn:example:atribuicao" },
};
const sharedSupport = {
  id: "00000000-0000-0000-0000-000000000008", content, sourceLabel: "Texto de apoio", sourceUrl: null,
};
const attribution = { kind: "external", originalReference: "12-B", institution: "Instituição" };
const reading = {
  challengeId, date: "2024-02-29",
  items: ["easy", "medium", "hard"].map((difficulty, index) => ({
    itemId: index ? `00000000-0000-0000-0000-00000000000${index}` : itemId,
    difficulty, subject: "Matemática", subtopic: "Álgebra", statement: content,
    attribution: { kind: "authorial" }, alternatives: [{ id: alternativeId, content }, { id: "b", content }],
    support: index < 2 ? sharedSupport : null,
  })),
};
reading.items[1].attribution = attribution;
reading.items[1].statement = [...content, { kind: "math", latex: "x^2" },
  { kind: "table", headers: ["Valor"], rows: [["1"]] }, image];
const graded = { correct: true, correctAlternativeId: alternativeId, solution: [...content, image] };
const response = (payload) => ({ rows: [{ payload }] });
const ok = (value) => ({ status: "ok", value });
const readSql = "SELECT challenge_access.read_today() AS payload";
const gradeSql = "SELECT challenge_access.grade_item($1::uuid, $2::text) AS payload";

let access;
let events;
let acquire;
let execute;

before(async () => {
  access = await loadChallengeAccessForNode({
    get(purpose) {
      events.push(["get", purpose]);
      acquire();
      return {
        async query(text, values) {
          events.push(["query", purpose, text, values]);
          return execute();
        },
      };
    },
  });
});

function arrange(result) {
  events = [];
  acquire = () => {};
  execute = () => result;
}

test("reads the validated challenge with one fixed query through the read pool", async () => {
  arrange(response(reading));
  const result = await access.readToday();
  assert.deepEqual(result, ok(reading));
  assert.notEqual(result.value, reading);
  assert.deepEqual(events, [["get", "read"], ["query", "read", readSql, undefined]]);
});

test("preserves the feature composition and shared support without inventing editorial fields or image paths", async () => {
  const input = structuredClone(reading);
  arrange(response(input));
  const result = await access.readToday();
  assert.equal(result.status, "ok");
  const { value } = result;
  assert.equal(value.challengeId, challengeId);
  assert.equal(value.date, reading.date);
  assert.deepEqual(value.items.map((item) => [item.itemId, item.difficulty, item.alternatives.map(({ id }) => id)]),
    reading.items.map((item) => [item.itemId, item.difficulty, [alternativeId, "b"]]));
  const [easy, medium, hard] = value.items;
  assert.deepEqual(easy.attribution, { kind: "authorial" });
  assert.deepEqual(medium.attribution, attribution);
  assert.deepEqual([easy.support, medium.support, hard.support], [sharedSupport, sharedSupport, null]);
  assert.deepEqual(medium.statement.map(({ kind }) => kind), ["text", "math", "table", "image"]);
  assert.deepEqual(medium.statement[3], image);
  for (const key of ["questionId", "versionId", "origin", "usagePermission", "correctAlternativeId", "solution"]) {
    assert.equal(Object.hasOwn(medium, key), false, key);
  }
  medium.statement[3].resource.sourceLabel = "Alterado no resultado";
  assert.deepEqual(input, reading);
});

test("grades once through the grading pool, preserving the original parameter bytes", async () => {
  arrange(response(graded));
  const submitted = itemId.toUpperCase();
  assert.deepEqual(await access.gradeItem(submitted, alternativeId), ok(graded));
  assert.deepEqual(events, [["get", "grading"], ["query", "grading", gradeSql, [submitted, alternativeId]]]);
});

test("rejects invalid inputs before acquiring any pool", async () => {
  arrange(response(graded));
  for (const [item, alternative] of [["not-a-uuid", "a"], [itemId, null], [itemId, "x\0y"], [itemId, "é".repeat(129)]]) {
    assert.deepEqual(await access.gradeItem(item, alternative), { status: "invalid_input" });
  }
  assert.deepEqual(events, []);
});

test("keeps SQL null separate from invalid rows, columns and payloads", async () => {
  for (const call of [() => access.readToday(), () => access.gradeItem(itemId, alternativeId)]) {
    arrange(response(null));
    assert.deepEqual(await call(), { status: "unavailable" });
    assert.equal(events.length, 2);
    for (const result of [{}, { rows: [] }, { rows: [{ payload: null }, { payload: null }] },
      { rows: [null] }, { rows: [{}] }, { rows: [Object.create({ payload: null })] },
      { rows: [{ payload: null, unexpected: true }] }, response(undefined), response("malformed")]) {
      arrange(result);
      assert.deepEqual(await call(), { status: "invalid_payload" });
      assert.equal(events.length, 2);
    }
  }
});

test("checks correctness against the exact submitted identifier", async () => {
  for (const id of [alternativeId.trim(), alternativeId.toLowerCase(), alternativeId.normalize("NFC"), "other"]) {
    arrange(response(graded));
    assert.deepEqual(await access.gradeItem(itemId, id), { status: "invalid_payload" });
    arrange(response({ ...graded, correct: false }));
    assert.deepEqual(await access.gradeItem(itemId, id), ok({ ...graded, correct: false }));
  }
  arrange(response({ ...graded, correct: false }));
  assert.deepEqual(await access.gradeItem(itemId, alternativeId), { status: "invalid_payload" });
});

test("sanitizes acquisition, configuration and query failures without retrying or falling back", async () => {
  const privateValue = "SENTINELA_DSN_SQL_PARAMETROS";
  for (const [purpose, call] of [["read", () => access.readToday()], ["grading", () => access.gradeItem(itemId, alternativeId)]]) {
    arrange(response(null));
    acquire = () => { throw new DatabaseError("configuration", privateValue); };
    assert.deepEqual(await call(), { status: "database_error" });
    assert.deepEqual(events, [["get", purpose]]);

    for (const error of [new DatabaseError("connection", privateValue), new Error(privateValue)]) {
      arrange(response(null));
      execute = () => { throw error; };
      assert.deepEqual(await call(), { status: "database_error" });
      assert.deepEqual(events.map(([event, pool]) => [event, pool]), [["get", purpose], ["query", purpose]]);
    }
  }
});

test("binds each standalone test import to the pools supplied for that route", async () => {
  arrange(response(reading));
  const next = await loadChallengeAccessForNode({
    get() {
      return { async query() { return response(null); } };
    },
  });
  assert.deepEqual(await next.readToday(), { status: "unavailable" });
  assert.deepEqual(events, []);
  assert.deepEqual(await access.readToday(), ok(reading));
  assert.equal(Object.hasOwn(globalThis, "ensinamathDatabasePools"), false);
});
