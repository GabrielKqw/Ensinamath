import assert from "node:assert/strict";
import test from "node:test";
import { checkExtractor, digest, maxPdf, normalizeItem, parseExtractionSource, readPdf, segmentPdf } from "../scripts/ingestion/extract.mts";
import { runWorker } from "../scripts/ingestion/pdf-container.mts";
import { line, makePdf } from "./fixtures/editorial-pdf.mjs";
import { occurrenceFixture } from "./fixtures/ingestion.mjs";

const skip = process.env.ENSINAMATH_REQUIRE_PDF !== "1" && "Requer o extrator Docker";
const oneColumn = [{ kind: "questions", bounds: [0, 0, 1, 1] }];
const twoColumns = [
  { kind: "questions", bounds: [0, 0, 0.48, 1] },
  { kind: "questions", bounds: [0.52, 0, 1, 1] },
];
const profile = {
  regions: oneColumn, pages: {}, questionPrefix: "Questao", expectedAlternatives: 2,
  answerHeading: "Gabarito", supportHeading: "Apoio", solutionHeading: "Resolucao", firstRowHeaders: true,
};
const evidence = { evidence: "autoral", reviewer: "curador", reviewedAt: "2026-12-02T09:00:00.000Z" };
const item = (bytes, number, pages) => ({
  itemId: "item-" + number, number, attribution: "Equipe de testes",
  occurrence: { ...occurrenceFixture("item-" + number), documentSha256: digest(bytes), pages },
});
const source = (bytes, items, custom = profile) => ({
  version: 1, items, pdf: { sha256: digest(bytes), extraction: evidence, storage: evidence, profile: custom },
});

test("extraction refuses a PDF manifest with unauthorized retention, extra fields or overlapping columns", () => {
  const bytes = makePdf([""]);
  const full = item(bytes, 1, [1]);
  const metadata = { itemId: "meta", occurrence: {
    ...full.occurrence, retention: { kind: "metadata_only", reason: "restrito", reviewer: "curador" },
  } };
  assert.equal(parseExtractionSource({ version: 1, items: [metadata] }).pdf, null);
  assert.throws(() => parseExtractionSource(source(bytes, [full, metadata])));
  assert.throws(() => parseExtractionSource(source(bytes, [full], { ...profile, regions: [...oneColumn, ...twoColumns] })));
  assert.throws(() => parseExtractionSource({ ...source(bytes, [full]), file: "../acervo.pdf" }));
});

test("real pdfplumber worker reads two columns, reconstructs pages and isolates the answer regions", {
  skip,
}, async () => {
  const latex = "\\frac{1}{2}+2^{3}";
  const bytes = makePdf([
    line(320, 750, "Questao 2. Calcule no dominio x > 0.") +
      line(40, 750, "Questao 1. Calcule.") + line(40, 720, "\\[" + latex + "\\]") +
      line(40, 690, "A) Nove") + line(40, 660, "B) Oito") + line(320, 720, "A) Sim"),
    line(40, 750, "B) Nao") + line(40, 720, "Resolucao") + line(40, 690, "Conclusao reservada."),
    line(40, 750, "2 B"),
  ]);
  const entries = [item(bytes, 1, [1]), item(bytes, 2, [1, 2])];
  const custom = { ...profile, pages: { 1: twoColumns, 3: [{ ...oneColumn[0], kind: "answers" }] } };
  const declared = parseExtractionSource(source(bytes, entries, custom));
  const pages = await readPdf(bytes, declared.pdf.profile, true);
  const segments = segmentPdf(pages, declared.pdf.profile, true);
  const first = normalizeItem(declared.items[0], segments, declared.pdf.profile);
  const second = normalizeItem(declared.items[1], segments, declared.pdf.profile);
  assert.deepEqual(first.candidate.statement[1], { kind: "math", latex });
  assert.deepEqual(second.candidate.alternatives.map(({ id }) => id), ["a", "b"]);
  assert.deepEqual(second.candidate.fragments.map(({ page }) => page).filter((page) => page === 2).length, 3);
  assert.ok(!JSON.stringify(second.candidate.statement).includes("Conclusao reservada"));
  assert.doesNotMatch(JSON.stringify(normalizeItem(declared.items[1], segmentPdf(pages, declared.pdf.profile),
    declared.pdf.profile)), /Conclusao reservada/);
  assert.deepEqual([...segments.official.get(2)], ["b"]);
  const unauthorizedPage = normalizeItem({ ...declared.items[1],
    occurrence: { ...declared.items[1].occurrence, pages: [1] } }, segments, declared.pdf.profile);
  assert.deepEqual(unauthorizedPage, { warnings: ["out_of_scope"], fragments: [] });
  assert.equal(segmentPdf(await readPdf(bytes, declared.pdf.profile, false), declared.pdf.profile).official.size, 0);
  await assert.rejects(readPdf(Buffer.from("malformed"), declared.pdf.profile, false));
});

test("real single-column PDF identifies tables, figures, malformed LaTeX and disordered options", {
  skip,
}, async () => {
  const table = "40 620 180 70 re S\n130 620 m 130 690 l S\n40 655 m 220 655 l S\n";
  const bytes = makePdf([
    line(40, 750, "Questao 1. Área 3 × 4 cm" ) + line(180, 754, "2", 8) +
      line(50, 666, "Lado") + line(140, 666, "Área") + line(50, 630, "3") + line(140, 630, "12") + table +
      "230 585 m 260 600 l 280 575 l h S\n" + line(40, 530, "A) Doze") + line(40, 500, "B) Nove") +
      line(40, 470, "Questao 2. Incompleta.") + line(40, 440, "B) Primeira") +
      line(40, 410, "A) Segunda") + line(40, 380, "Questao 3. Errada.") + line(40, 350, "\\[\\frac{1}\\]") +
      line(40, 320, "A) Uma") + line(40, 290, "B) Duas") +
      line(40, 260, "Questao 4. Sem opcao.") + line(40, 230, "A) Uma"),
  ], { catalog: "/OpenAction << /S /JavaScript /JS (throw 'active PDF') >>" });
  const declared = parseExtractionSource(source(bytes, [1, 2, 3, 4].map((n) => item(bytes, n, [1]))));
  const result = segmentPdf(await readPdf(bytes, declared.pdf.profile, false), declared.pdf.profile);
  const [first, second, third, fourth] = declared.items.map((item) => normalizeItem(item, result, declared.pdf.profile));
  assert.deepEqual(first.candidate.statement.find(({ kind }) => kind === "table"), {
    kind: "table", headers: ["Lado", "Área"], rows: [["3", "12"]],
  });
  assert.match(JSON.stringify(first.candidate.statement), /3 × 4 cm/);
  assert.ok(first.warnings.includes("math_review") && first.warnings.includes("figure_review"));
  assert.ok(first.fragments.some(({ event }) => event.kind === "figure"));
  assert.ok(first.fragments.every(({ event }) => event.bounds.length === 4));
  assert.ok(second.warnings.includes("alternative_order"));
  assert.ok(third.warnings.includes("invalid_content"));
  assert.ok(fourth.warnings.includes("incomplete"));
  assert.equal(second.candidate, undefined);
});

test("extractor verifies kernel isolation and rejects excessive PDF input and page count", {
  skip,
}, async () => {
  await checkExtractor();
  await assert.rejects(runWorker(Buffer.alloc(0), true, 1), /pdf_limit/);
  await assert.rejects(readPdf(Buffer.alloc(maxPdf + 1), profile, false), /pdf_limit/);
  const bytes = makePdf(Array(401).fill(""));
  await assert.rejects(readPdf(bytes, profile, false), /pdf_limit/);
});

test("281 pages preserve source numbering and question continuity across worker intervals", {
  skip,
}, async () => {
  const streams = Array(281).fill("");
  streams[99] = line(40, 750, "Questao 1. Teste.") + line(40, 720, "A) Certo");
  streams[100] = line(40, 750, "B) Errado");
  streams[280] = line(40, 750, "1 A");
  const bytes = makePdf(streams);
  const custom = { ...profile, pages: { 281: [{ kind: "answers", bounds: [0, 0, 1, 1] }] } };
  const declared = parseExtractionSource(source(bytes, [item(bytes, 1, [100, 101])], custom));
  const segments = segmentPdf(await readPdf(bytes, declared.pdf.profile, true), declared.pdf.profile);
  const result = normalizeItem(declared.items[0], segments, declared.pdf.profile);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.candidate.fragments.map(({ page }) => page), [100, 100, 101]);
  assert.deepEqual(result.candidate.fragments.at(-1).bounds.slice(0, 1), [40]);
  assert.deepEqual([...segments.official.get(1)], ["a"]);
});

test("an over-budget interval is isolated from the preceding and following questions", { skip }, async () => {
  const complete = (number) => line(40, 750, "Questao " + number + ". Teste.") +
    line(40, 720, "A) Certo") + line(40, 690, "B) Errado");
  const dense = Array.from({ length: 100 }, (_, index) => {
    const y = 750 - index * 7;
    return line(40, y, "x".repeat(150), 4) + line(341, y + 0.8, "s", 2);
  }).join("");
  const streams = Array(201).fill("");
  streams[0] = complete(1);
  streams[1] = complete(2);
  streams.fill(dense, 100, 130);
  streams[200] = complete(3);
  const bytes = makePdf(streams);
  const declared = parseExtractionSource(source(bytes, [item(bytes, 1, [1]), item(bytes, 3, [201])]));
  const pages = await readPdf(bytes, declared.pdf.profile, false);
  assert.equal(pages[100].error, "page_error");
  assert.equal(pages[199].error, "page_error");
  const segments = segmentPdf(pages, declared.pdf.profile);
  assert.deepEqual(declared.items.map((entry) => normalizeItem(entry, segments, declared.pdf.profile).warnings), [[], []]);
});

test("malformed page interrupts its continuation and leaves other questions recoverable", {
  skip,
}, async () => {
  const good = (number) => line(40, 750, "Questao " + number + ". Teste.") + line(40, 720, "A) Certo") + line(40, 690, "B) Errado");
  const bytes = makePdf([good(1) + line(40, 500, "Questao 2. Continua."), "", good(3)], { media: { 1: "0 0 21000 800" } });
  const declared = parseExtractionSource(source(bytes, [item(bytes, 1, [1]), item(bytes, 2, [1, 2]), item(bytes, 3, [3])]));
  const result = segmentPdf(await readPdf(bytes, declared.pdf.profile, false), declared.pdf.profile);
  const [first, second, third] = declared.items.map((item) => normalizeItem(item, result, declared.pdf.profile));
  assert.ok(first.candidate);
  assert.equal(second.candidate, undefined);
  assert.ok(second.warnings.includes("page_error"));
  assert.ok(third.candidate);
});
