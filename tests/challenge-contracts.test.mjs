import assert from "node:assert/strict";
import test from "node:test";
import {
  parseGradeItemInput,
  parseGradeItemPayload,
  parseReadTodayPayload,
} from "../src/features/daily-challenge/challenge-contracts.ts";

const uuid = (last) => `00000000-0000-0000-0000-00000000000${last}`;
const alternativeId = "  Opção A\u0301 😀  ";
const invalidPayload = { status: "invalid_payload" };
const invalidInput = { status: "invalid_input" };
const ok = (value) => ({ status: "ok", value });

const text = () => ({ kind: "text", text: "Calcule o valor de \\(x\\)." });
const table = () => ({ kind: "table", headers: ["", "Valor"], rows: [["A", "1"], ["B", ""]] });
const image = () => ({
  kind: "image", assetId: uuid(8), alt: "Figura", caption: "Legenda",
  resource: { mimeType: "image/png", width: 320, height: 180, sourceLabel: "Fonte",
    sourceUrl: "https://example.invalid/atribuicao" },
});

function reading() {
  const items = ["easy", "medium", "hard"].map((difficulty, index) => ({
    itemId: uuid(index + 1), difficulty, subject: "Matemática", subtopic: "Álgebra",
    statement: [text()], attribution: { kind: "authorial" },
    alternatives: [alternativeId, "option-2"].map((id) => ({ id, content: [text()] })),
    support: null,
  }));
  items[0].statement.push({ kind: "math", latex: "x^2" }, table(), image());
  items[0].attribution = { kind: "external", author: "Autoria", sourceName: "Fonte", institution: "Instituição",
    examName: "Prova", examYear: 2024, phase: "Primeira", originalReference: "12-B",
    officialUrl: "https://example.invalid/prova" };
  items[0].support = { id: uuid(7), content: [text()], sourceLabel: "Referência", sourceUrl: null };
  items[1].attribution = { kind: "authorial", author: "Autoria", sourceName: "Créditos" };
  return { challengeId: uuid(9), date: "2024-02-29", items };
}

const grading = () => ({ correct: false, correctAlternativeId: alternativeId, solution: [text(), image()] });

test("presents legacy EnsinaMath authors as RoadMath while preserving other credits", () => {
  for (const legacyAuthor of ["EnsinaMath", "ENSINAMATH", "EnsinaMath · questões autorais produzidas com assistência de IA"]) {
    const input = reading();
    input.items[0].attribution.author = legacyAuthor;
    input.items[1].attribution.author = legacyAuthor;
    input.items[2].attribution.author = legacyAuthor;
    const expected = structuredClone(input);
    expected.items[1].attribution.author = "RoadMath";
    expected.items[2].attribution.author = "RoadMath";
    assert.deepEqual(parseReadTodayPayload(freezeTree(input)), ok(expected));
    assert.equal(input.items[1].attribution.author, legacyAuthor);
  }
});

function freezeTree(value) {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) freezeTree(child);
    Object.freeze(value);
  }
  return value;
}

test("accepts the complete SQL projection and rebuilds nested objects and arrays", () => {
  const input = freezeTree(reading());
  const result = parseReadTodayPayload(input);
  assert.deepEqual(result, ok(input));
  assert.notEqual(result.value, input);
  assert.notEqual(result.value.items, input.items);
  const [item] = result.value.items;
  const [original] = input.items;
  assert.notEqual(item, original);
  assert.notEqual(item.attribution, original.attribution);
  assert.notEqual(item.alternatives[0].content[0], original.alternatives[0].content[0]);
  assert.notEqual(item.support.content[0], original.support.content[0]);
  assert.notEqual(item.statement[2].headers, original.statement[2].headers);
  assert.notEqual(item.statement[2].rows[0], original.statement[2].rows[0]);
  assert.notEqual(item.statement[3].resource, original.statement[3].resource);

  const answer = freezeTree(grading());
  const grade = parseGradeItemPayload(answer);
  assert.deepEqual(grade, ok(answer));
  assert.notEqual(grade.value.solution[1].resource, answer.solution[1].resource);
});

test("accepts omitted projected optionals, null support, support URLs and tables without rows", () => {
  const input = reading();
  const item = input.items[0];
  item.attribution = { kind: "external" };
  item.support.sourceUrl = "https://example.invalid/apoio";
  item.statement[2].rows = [];
  delete item.statement[3].caption;
  delete item.statement[3].resource.sourceUrl;
  item.statement[3].alt = "";
  assert.deepEqual(parseReadTodayPayload(input), ok(input));
  const answer = { ...grading(), correct: true, solution: [item.statement[3]] };
  assert.deepEqual(parseGradeItemPayload(answer), ok(answer));
});

test("preserva o ID curricular mesmo quando o rótulo histórico é diferente", () => {
  const input = reading();
  Object.assign(input.items[0], { subjectId: "functions", subject: "Rótulo histórico" });
  assert.deepEqual(parseReadTodayPayload(input), ok(input));
  input.items[0].subjectId = "Rótulo histórico";
  assert.deepEqual(parseReadTodayPayload(input), invalidPayload);
});

test("distinguishes SQL null from a malformed payload", () => {
  for (const parse of [parseReadTodayPayload, parseGradeItemPayload]) {
    assert.deepEqual(parse(null), { status: "unavailable" });
    for (const value of [undefined, [], 1, true, "null", {}, Object.create({ correct: true })]) {
      assert.deepEqual(parse(value), invalidPayload);
    }
  }
});

test("requires every projected field and its exact type", () => {
  for (const change of [
    (p) => delete p.challengeId, (p) => delete p.date, (p) => delete p.items,
    (p) => delete p.items[0].itemId, (p) => delete p.items[0].difficulty,
    (p) => delete p.items[0].subject, (p) => { p.items[0].subject = 3; },
    (p) => delete p.items[0].subtopic, (p) => { p.items[0].subtopic = null; },
    (p) => delete p.items[0].statement, (p) => { p.items[0].statement = []; },
    (p) => delete p.items[0].attribution, (p) => delete p.items[0].attribution.kind,
    (p) => { p.items[0].attribution.kind = "entrance-exam"; },
    (p) => { p.items[0].attribution.examYear = 1.5; },
    (p) => { p.items[0].attribution.examYear = 2 ** 31; },
    (p) => { p.items[0].attribution.author = null; },
    (p) => { p.items[1].attribution.examYear = 2024; },
    (p) => delete p.items[0].alternatives, (p) => delete p.items[0].alternatives[0].id,
    (p) => delete p.items[0].alternatives[0].content, (p) => delete p.items[0].support,
    (p) => delete p.items[0].support.id, (p) => delete p.items[0].support.content,
    (p) => delete p.items[0].support.sourceLabel, (p) => delete p.items[0].support.sourceUrl,
    (p) => { p.items[0].support.sourceUrl = 0; },
    (p) => { p.items[0].statement[3].caption = null; },
    (p) => { p.items[0].statement[3].resource.sourceUrl = null; },
  ]) {
    const input = reading();
    change(input);
    assert.deepEqual(parseReadTodayPayload(input), invalidPayload);
  }
  for (const change of [
    (p) => delete p.correct, (p) => { p.correct = "false"; },
    (p) => delete p.correctAlternativeId, (p) => delete p.solution,
    (p) => { p.solution = []; }, (p) => { p.solution = null; },
  ]) {
    const input = grading();
    change(input);
    assert.deepEqual(parseGradeItemPayload(input), invalidPayload);
  }
});

test("rejects extra fields at every level without reflecting private data", () => {
  const secret = "SENTINELA_PRIVADA";
  for (const add of [
    (p) => { p.correctAlternativeId = secret; },
    (p) => { p.items[0].solution = [secret]; },
    (p) => { p.items[0].attribution.permissionEvidence = secret; },
    (p) => { p.items[0].alternatives[0].isCorrect = secret; },
    (p) => { p.items[0].support.internalNotes = secret; },
    (p) => { p.items[0].statement[0].extra = secret; },
    (p) => { p.items[0].statement[1].extra = secret; },
    (p) => { p.items[0].statement[2].extra = secret; },
    (p) => { p.items[0].statement[3].src = secret; },
    (p) => { p.items[0].statement[3].resource.objectKey = secret; },
  ]) {
    const payload = reading();
    add(payload);
    assert.deepEqual(parseReadTodayPayload(payload), invalidPayload);
  }
  assert.deepEqual(parseGradeItemPayload({ ...grading(), itemId: secret }), invalidPayload);
  const payload = reading();
  Object.defineProperty(payload, "hidden", { value: secret });
  assert.deepEqual(parseReadTodayPayload(payload), invalidPayload);
});

test("rejects blank fields constrained by SQL while preserving unrestricted attribution text", () => {
  for (const [locate, key] of [
    [(p) => p.items[0], "subject"], [(p) => p.items[0], "subtopic"],
    [(p) => p.items[0].support, "sourceLabel"],
    [(p) => p.items[0].statement[3].resource, "sourceLabel"],
    [(p) => p.items[0].statement[3].resource, "mimeType"],
  ]) {
    for (const value of ["", " \r\n\t"]) {
      const payload = reading();
      locate(payload)[key] = value;
      assert.equal(parseReadTodayPayload(payload).status, "invalid_payload", key);
    }
  }
  const payload = reading();
  payload.items[0].attribution.author = "";
  payload.items[0].attribution.officialUrl = "";
  payload.items[0].support.sourceUrl = "";
  payload.items[0].statement[3].resource.sourceUrl = "";
  assert.deepEqual(parseReadTodayPayload(payload), ok(payload));
});

test("validates civil dates without comparing them with the current date", () => {
  for (const date of ["0001-01-01", "2000-02-29", "2024-02-29", "2099-12-31"]) {
    const input = { ...reading(), date };
    assert.deepEqual(parseReadTodayPayload(input), ok(input));
  }
  for (const date of ["0000-01-01", "1900-02-29", "2023-02-29", "2024-04-31", "2024-02-30", "2024-00-01",
    "2024-01-00", "2024-13-01", "2024-2-09", "2024-02-29T00:00:00Z", "2024-02-29\n", null]) {
    assert.deepEqual(parseReadTodayPayload({ ...reading(), date }), invalidPayload);
  }
});

test("requires hyphenated UUIDs without imposing version or variant bits", () => {
  const upper = "ABCDEFAB-CDEF-0000-0000-ABCDEFABCDEF";
  assert.deepEqual(parseGradeItemInput(upper, alternativeId), ok({ itemId: upper, alternativeId }));
  for (const value of [null, 42, "{}", uuid(1).replaceAll("-", ""), `${uuid(1)}\n`, uuid("X")]) {
    assert.deepEqual(parseGradeItemInput(value, alternativeId), invalidInput);
    for (const set of [
      (p) => { p.challengeId = value; }, (p) => { p.items[0].itemId = value; },
      (p) => { p.items[0].support.id = value; }, (p) => { p.items[0].statement[3].assetId = value; },
    ]) {
      const input = reading();
      set(input);
      assert.deepEqual(parseReadTodayPayload(input), invalidPayload);
    }
  }
  const input = reading();
  input.items[0].itemId = upper;
  input.items[1].itemId = upper.toLowerCase();
  assert.deepEqual(parseReadTodayPayload(input), invalidPayload);
});

test("rejects non-data properties without invoking getters or exposing their values", () => {
  let calls = 0;
  const answer = grading();
  Object.defineProperty(answer.solution[0], "kind", { get() { calls++; return "text"; } });
  assert.deepEqual(parseGradeItemPayload(answer), invalidPayload);
  assert.equal(calls, 0);

  const payload = reading();
  payload.items[Symbol("private")] = "SENTINELA_PRIVADA";
  assert.deepEqual(parseReadTodayPayload(payload), invalidPayload);
});

test("enforces composition, item identity, order, and alternative cardinality", () => {
  for (const change of [
    (p) => p.items.pop(), (p) => p.items.push(p.items[0]), (p) => p.items.reverse(),
    (p) => { p.items[1].difficulty = "easy"; }, (p) => { p.items[1].itemId = p.items[0].itemId; },
    (p) => p.items[0].alternatives.pop(),
    (p) => p.items[0].alternatives.push(...[3, 4, 5, 6].map((i) => ({ id: `option-${i}`, content: [text()] }))),
    (p) => { p.items[0].alternatives[1].id = p.items[0].alternatives[0].id; },
    (p) => delete p.items[1],
  ]) {
    const input = reading();
    change(input);
    assert.deepEqual(parseReadTodayPayload(input), invalidPayload);
  }
  const input = reading();
  input.items[0].alternatives.push(...[3, 4, 5].map((i) => ({ id: `option-${i}`, content: [text()] })));
  assert.deepEqual(parseReadTodayPayload(input), ok(input));
});

test("applies the same UTF-8 alternative ID contract to read, input and grade", () => {
  for (const [id, valid] of [
    [alternativeId, true], ["A".repeat(255), true], ["A".repeat(256), true], ["A".repeat(257), false],
    ["é".repeat(127) + "a", true], ["é".repeat(128), true], ["é".repeat(128) + "a", false],
    ["😀".repeat(64), true], ["😀".repeat(64) + "a", false],
    ["a\u0000b", false], ["\uD800", false], ["a\uDC00", false], ["\uD800x\uDC00", false],
    ["", false], [" \t\n\u00A0\u0085\uFEFF", false], [null, false], [4, false],
  ]) {
    const input = reading();
    input.items[0].alternatives[0].id = id;
    assert.deepEqual(parseReadTodayPayload(input), valid ? ok(input) : invalidPayload);
    assert.deepEqual(parseGradeItemInput(uuid(1), id), valid ? ok({ itemId: uuid(1), alternativeId: id }) : invalidInput);
    const answer = { ...grading(), correctAlternativeId: id };
    assert.deepEqual(parseGradeItemPayload(answer), valid ? ok(answer) : invalidPayload);
  }
  const input = reading();
  for (const [index, id] of ["É", "E\u0301"].entries()) input.items[0].alternatives[index].id = id;
  assert.deepEqual(parseReadTodayPayload(input), ok(input));
});

test("validates all block variants in every body and rejects invalid table grids", () => {
  for (const invalidBlock of [
    null, { kind: "unknown" }, { kind: "text" }, { kind: "text", text: {} }, { kind: "math", latex: 2 },
    { ...table(), headers: [] }, { ...table(), rows: [["A"]] }, { ...table(), rows: [["A", "B", "C"]] },
    { ...table(), rows: [["A", { text: "sentinela" }]] }, { ...table(), rows: [null] },
    { ...table(), headers: Array(2) }, { ...table(), rows: Array(2) },
    { ...image(), alt: null }, { ...image(), resource: null },
  ]) {
    const payload = reading();
    payload.items[0].statement = [text(), invalidBlock];
    assert.deepEqual(parseReadTodayPayload(payload), invalidPayload);
    assert.deepEqual(parseGradeItemPayload({ ...grading(), solution: [invalidBlock] }), invalidPayload);
  }
  const input = reading();
  input.items[0].alternatives[0].content = [];
  assert.deepEqual(parseReadTodayPayload(input), invalidPayload);
  const withBadSupport = reading();
  withBadSupport.items[0].support.content = [{ kind: "text" }];
  assert.deepEqual(parseReadTodayPayload(withBadSupport), invalidPayload);
});

test("requires dimensions to be positive PostgreSQL integers and resource metadata to be present", () => {
  for (const field of ["width", "height"]) {
    for (const value of [undefined, 0, -1, 1.5, Infinity, NaN, "320", 2 ** 31]) {
      const answer = grading();
      answer.solution[1].resource[field] = value;
      assert.deepEqual(parseGradeItemPayload(answer), invalidPayload);
    }
  }
  for (const field of ["mimeType", "sourceLabel"]) {
    const answer = grading();
    delete answer.solution[1].resource[field];
    assert.deepEqual(parseGradeItemPayload(answer), invalidPayload);
  }
});
