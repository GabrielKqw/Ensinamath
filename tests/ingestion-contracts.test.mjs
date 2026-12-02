import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ingestKey, IngestionError, parseExtractedItem, parseImportReceipt, parseOccurrence,
  parseReviewedItem, toImportPayload,
} from "../scripts/ingestion/contracts.mts";
import { extractedFixture, occurrenceFixture, reviewedFixture } from "./fixtures/ingestion.mjs";

const reject = (parser, value) => assert.throws(() => parser(value), (error) =>
  error instanceof IngestionError && error.code === "invalid_package" && error.message === "invalid_package");

test("all four private contracts accept V1 and reject unknown versions and properties", () => {
  for (const [parser, value] of [
    [parseOccurrence, occurrenceFixture()], [parseExtractedItem, extractedFixture()],
    [parseReviewedItem, reviewedFixture()], [parseImportReceipt, {
      version: 1, batchId: "piloto", itemId: "questao-1", result: "failed", error: "database_error",
    }],
  ]) {
    assert.deepEqual(parser(value), value);
    reject(parser, { ...value, version: 2 });
    reject(parser, { ...value, password: "never emit this" });
    reject(parser, null);
  }
});

test("metadata-only occurrences contain just identifiers and cannot carry extracted or reviewed content", () => {
  const occurrence = { ...occurrenceFixture(), retention: {
    kind: "metadata_only", reason: "procedencia-pendente", reviewer: "curador",
  } };
  assert.deepEqual(parseOccurrence(occurrence), occurrence);
  reject(parseOccurrence, { ...occurrence, statement: "conteúdo não autorizado" });
  reject(parseExtractedItem, { ...extractedFixture(), occurrence });
  reject(parseReviewedItem, { ...reviewedFixture(), occurrence });
  reject(parseOccurrence, { ...occurrenceFixture(), retention: { kind: "full" } });
  reject(parseOccurrence, { ...occurrenceFixture(), retention: {
    ...occurrenceFixture().retention, reviewedAt: "2026-02-30T09:00:00Z",
  } });
});

test("occurrence key identifies the immutable logical locator independently of file integrity", () => {
  const occurrence = occurrenceFixture();
  const key = ingestKey(occurrence);
  assert.match(key, /^ingest-v1:[a-f0-9]{64}$/);
  assert.equal(ingestKey({ ...occurrence, documentSha256: "a".repeat(64), pages: [1, 2] }), key);
  assert.notEqual(ingestKey({ ...occurrence, edition: "2027" }), key);
  reject(parseOccurrence, { ...occurrence, documentId: "um\ndois" });
  reject(parseOccurrence, { ...occurrence, pages: [2, 1] });
  reject(parseOccurrence, { ...occurrence, documentSha256: "xyz" });
});

test("extracted fragments require nondegenerate coordinates and valid blocks", () => {
  const item = extractedFixture();
  reject(parseExtractedItem, { ...item, fragments: [{ ...item.fragments[0], bounds: [8, 3, 5, 6] }] });
  reject(parseExtractedItem, { ...item, alternatives: [item.alternatives[0]] });
});

test("reviewed package enforces the rubric, credits, usage and the independent result", () => {
  const item = reviewedFixture();
  reject(parseReviewedItem, { ...item, difficulty: "hard" });
  assert.equal(parseReviewedItem({ ...item, difficulty: "hard", review: {
    ...item.review, difficultyException: "referencia-excecao",
  } }).difficulty, "hard");
  reject(parseReviewedItem, { ...item, source: { ...item.source, publicationAllowed: false } });
  reject(parseReviewedItem, { ...item, source: { ...item.source, kind: "external_adapted" } });
  const adapted = { ...item, source: {
    ...item.source, kind: "external_adapted", originalReference: "A-12",
    adaptation: { changes: "Foram trocados os valores.", evidence: "permissao-para-adaptar" },
  } };
  assert.equal(toImportPayload(parseReviewedItem(adapted)).source.kind, "external");
  reject(parseReviewedItem, { ...item, review: { ...item.review, independentAlternativeId: "b" } });
  assert.equal(parseReviewedItem({ ...item, review: {
    ...item.review, independentAlternativeId: "b", officialOutcome: "resolved", resolutionEvidence: "parecer-humano",
  } }).review.independentAlternativeId, "b");
  reject(parseReviewedItem, { ...item, secondarySubtopicIds: [item.primarySubtopicId] });
  reject(parseReviewedItem, { ...item, primarySubtopicId: "nao_existe" });
});

test("invalid alternatives, LaTeX, table shape and image references fail closed", () => {
  const item = reviewedFixture();
  reject(parseReviewedItem, { ...item, alternatives: [item.alternatives[0], item.alternatives[0]] });
  reject(parseReviewedItem, { ...item, alternatives: [item.alternatives[0], {
    ...item.alternatives[1], id: "á".repeat(129),
  }] });
  reject(parseReviewedItem, { ...item, correctAlternativeId: "missing" });
  for (const block of [
    { kind: "text", text: "Fórmula \\(  \\)" }, { kind: "math", latex: "\\frac{" },
    { kind: "table", headers: ["x", "y"], rows: [["1"]] },
    { kind: "image", assetId: "44444444-4444-4444-4444-444444444444", alt: "Figura" },
  ]) reject(parseReviewedItem, { ...item, statement: [block] });
});

test("math review records the methods used and requires human identity only for human review", () => {
  const item = reviewedFixture();
  const automated = { evidence: "ficha-tecnica", methods: ["ai_assisted", "computational"] };
  for (const mathReview of [
    automated,
    { ...automated, methods: ["computational"] },
    { ...automated, methods: ["ai_assisted"] },
    { ...item.mathReview, methods: ["human"] },
    { ...item.mathReview, methods: ["human", "computational"] },
  ]) {
    const payload = toImportPayload(parseReviewedItem({ ...item, mathReview }));
    assert.deepEqual(payload.mathReview.methods, mathReview.methods);
    assert.equal(Object.hasOwn(payload.mathReview, "reviewer"), mathReview.methods.includes("human"));
    assert.equal(Object.hasOwn(payload.mathReview, "reviewedAt"), mathReview.methods.includes("human"));
  }
  for (const mathReview of [
    { ...automated, methods: [] },
    { ...automated, methods: ["ai_assisted", "ai_assisted"] },
    { ...automated, methods: ["other"] },
    { ...automated, methods: ["human"] },
    { ...automated, evidence: " " },
    { ...automated, reviewer: item.mathReview.reviewer },
    { ...automated, reviewedAt: item.mathReview.reviewedAt },
    { ...item.mathReview, methods: ["human"], reviewedAt: "2026-02-30T10:00:00Z" },
  ]) reject(parseReviewedItem, { ...item, mathReview });
});

test("resources use canonical local paths and enforce their presentation scope", () => {
  const item = reviewedFixture();
  const id = "44444444-4444-4444-4444-444444444444";
  const image = { kind: "image", assetId: id, alt: "Dois pontos" };
  const asset = { ...item.mathReview, id, visibility: "solution_only", objectKey: `assets/${id}.png`,
    mimeType: "image/png", width: 1, height: 1, sha256: "a".repeat(64), sourceLabel: "Autoral", publicationAllowed: true };
  const reviewed = { ...item, solution: [image], assets: [asset] };
  assert.deepEqual(parseReviewedItem(reviewed), reviewed);
  reject(parseReviewedItem, { ...reviewed, statement: [image] });
  reject(parseReviewedItem, { ...reviewed, assets: [{ ...asset, objectKey: `assets/../${id}.png` }] });
  reject(parseReviewedItem, { ...reviewed, assets: [{ ...asset, sourceUrl: "https://user:pass@example.org" }] });
  reject(parseReviewedItem, { ...reviewed, support: {
    ...item.mathReview, id, content: item.statement, sourceLabel: "Autoral", publicationAllowed: false,
  } });
});

test("only persistable projections go to SQL and the evidence binds private decisions", () => {
  const reviewed = reviewedFixture();
  const projected = toImportPayload(parseReviewedItem(reviewed));
  assert.equal(projected.documentId, reviewed.occurrence.documentId);
  assert.equal(projected.source.publicationAllowed, undefined);
  assert.equal(projected.review, undefined);
  assert.equal(JSON.parse(projected.mathReview.evidence).reference, reviewed.mathReview.evidence);
  assert.equal(toImportPayload(parseReviewedItem({ ...reviewed, review: {
    ...reviewed.review,
  } })).mathReview.evidence, projected.mathReview.evidence);
  const reordered = { ...reviewed, source: Object.fromEntries(Object.entries(reviewed.source).reverse()) };
  assert.equal(toImportPayload(parseReviewedItem(reordered)).mathReview.evidence, projected.mathReview.evidence);
  assert.notEqual(toImportPayload(parseReviewedItem({ ...reviewed, review: {
    ...reviewed.review, duplicateEvidence: "outra-evidencia",
  } })).mathReview.evidence, projected.mathReview.evidence);
});

test("receipt variants accept only operational identifiers and fixed errors", () => {
  const receipt = { version: 1, batchId: "piloto", itemId: "questao-1", ingestKey: ingestKey(occurrenceFixture()) };
  const completed = { ...receipt, result: "reused", questionId: receipt.ingestKey,
    versionId: "a36b096d-44e8-4d1d-a0b4-66a58866db23" };
  assert.deepEqual(parseImportReceipt(completed), completed);
  reject(parseImportReceipt, { ...completed, questionId: "outra-identidade" });
  reject(parseImportReceipt, { ...receipt, result: "metadata_only", versionId: completed.versionId });
  reject(parseImportReceipt, { ...receipt, result: "failed", error: "postgres://user:secret@server" });
  reject(parseImportReceipt, { ...receipt, result: "failed", error: "unsafe_path", batchId: "../secreto" });
});
