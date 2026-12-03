import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { digest } from "../../scripts/ingestion/extract.mts";
import { line, makePdf } from "./editorial-pdf.mjs";
import { occurrenceFixture, reviewedFixture } from "./ingestion.mjs";

const root = resolve(import.meta.dirname, "../..");
const area = join(root, ".ingestion");
const evidence = { evidence: "ficha-autoral", reviewer: "curador", reviewedAt: "2026-12-02T09:00:00.000Z" };
const region = { kind: "questions", bounds: [0, 0, 1, 1] };
const profile = {
  regions: [region], pages: { 2: [{ ...region, kind: "answers" }] }, questionPrefix: "Questao",
  expectedAlternatives: 2, answerHeading: "Gabarito", solutionHeading: "Resolucao", firstRowHeaders: true,
};
const question = (number, y) => line(40, y, "Questao " + number + ". Valor da fracao? <script>alert(1)</script>") +
  line(40, y - 30, "\\[\\frac{1}{2}\\]") + line(40, y - 60, "A) Um") + line(40, y - 90, "B) Meio");
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJAcAAAAASUVORK5CYII=", "base64");

export async function exerciseEditorialFlow(onReviewed) {
  const batchId = "qa-" + randomUUID();
  const batch = join(area, batchId);
  const assetId = randomUUID();
  const image = { id: assetId, objectKey: "assets/" + assetId + ".png", mimeType: "image/png",
    width: 1, height: 1, sha256: digest(png), ...evidence };
  const assetPath = join(area, ...image.objectKey.split("/"));
  for (const name of ["sources", "normalization", "assist"]) await mkdir(join(batch, name), { recursive: true });
  await mkdir(join(area, "assets"), { recursive: true });
  try {
    const json = (location, name, value) => writeFile(join(batch, location, name + ".json"), JSON.stringify(value));
    const read = async (location, name) => JSON.parse(await readFile(join(batch, location, name + ".json"), "utf8"));
    function run(mode, item, exit = 0) {
      const args = [join(root, "scripts", "ingestion", "cli.mts"), mode, batchId, ...(item ? [item] : [])];
      const result = spawnSync(process.execPath, args, { cwd: root, encoding: "utf8", timeout: 40_000, windowsHide: true });
      assert.equal(result.status, exit, result.stdout + result.stderr);
      assert.doesNotMatch(result.stdout + result.stderr, /<script>|Conclusao reservada|GABARITO INTERNO/);
      return result.stdout.trim().split("\n").filter(Boolean).map(JSON.parse);
    }
    async function document(sourceId, bytes, entries, grants = {}) {
      const sha256 = digest(bytes);
      const items = entries.map(([itemId, number]) => ({
        itemId, number, attribution: "Autoria <b>RoadMath</b>",
        occurrence: { ...occurrenceFixture(itemId), documentSha256: sha256, pages: [1] },
      }));
      await writeFile(join(batch, "sources", sourceId + ".pdf"), bytes);
      await json("sources", sourceId, {
        version: 1, items, pdf: { sha256, extraction: evidence, storage: evidence, profile, ...grants },
      });
    }
    const good = makePdf([
      question(1, 750) + question(2, 580) + line(40, 450, "Resolucao") + line(40, 420, "Conclusao reservada."),
      line(40, 750, "GABARITO INTERNO") + line(40, 720, "1 B") + line(40, 690, "2 A"),
    ]);
    await document("a-good", good, [["one", 1], ["peer", 2]], { officialKey: evidence, sourceSolution: evidence });
    await document("b-bad", Buffer.from("%PDF-malformed"), [["retry", 1]]);
    const metadata = { version: 1, documentId: "restrito", edition: "2026", reference: "meta",
      retention: { kind: "metadata_only", reason: "revisao-pendente", reviewer: "curador" } };
    await json("sources", "c-meta", { version: 1, items: [{ itemId: "meta", occurrence: metadata }] });
    // A directory occupying the PDF path would fail if the metadata lane tried to open it.
    await mkdir(join(batch, "sources", "c-meta.pdf"));
    const first = run("--extract", undefined, 1);
    assert.deepEqual(first.map(({ result }) => result), ["extracted", "needs_review", "failed", "metadata_only"]);
    assert.equal(first[2].code, "pdf_worker_failed");
    const prior = await readFile(join(batch, "checkpoints", "one.json"));
    await document("b-bad", makePdf([question(1, 750)]), [["retry", 1]]);
    assert.deepEqual(run("--extract").map(({ result }) => result), ["reused", "reused", "extracted", "reused"]);
    assert.deepEqual(await readFile(join(batch, "checkpoints", "one.json")), prior);
    await writeFile(join(batch, "checkpoints", "one.json"), "{");
    assert.deepEqual(run("--extract", undefined, 1).slice(0, 2).map(({ result }) => result), ["failed", "reused"]);
    await writeFile(join(batch, "checkpoints", "one.json"), prior);
    assert.deepEqual(Object.keys(await read("checkpoints", "meta")).sort(), ["fingerprint", "result", "sourceId", "version"]);
    assert.equal(run("--normalize", "meta")[0].result, "staged");
    assert.deepEqual(await read("items", "meta"), metadata);
    assert.equal(run("--preview", "meta", 1).length, 0);
    assert.equal(run("--assist-request", "meta", 1).length, 0);

    const stage = async (id) => {
      const checkpoint = await read("checkpoints", id);
      const candidate = checkpoint.candidate;
      candidate.statement.push({ kind: "image", assetId, alt: 'Figura " onclick="alert(2)', caption: "<svg>legenda</svg>" });
      candidate.support = [{ kind: "table", headers: ["Medida"], rows: [["\\(1/2\\)"]] }];
      const adaptation = { changes: "Apoio autoral acrescentado à fixture.", ...evidence };
      await json("normalization", id, {
        version: 1, checkpointSha256: digest(await readFile(join(batch, "checkpoints", id + ".json"))),
        kind: "adapted", candidate, adaptation, assets: [image], ...evidence,
      });
      const [entry] = run("--normalize", id);
      assert.equal(entry.result, "staged");
      assert.equal(run("--normalize", id)[0].result, "reused");
      return { candidate, adaptation, ...entry };
    };
    await writeFile(assetPath, png);
    const { candidateSha256, candidate, adaptation } = await stage("one");
    const peer = await stage("peer");

    assert.equal(run("--preview", "one")[0].result, "preview_ready");
    const html = await readFile(join(batch, "preview", "one.html"), "utf8");
    assert.match(html, /<math/);
    assert.match(html, /<table>/);
    assert.match(html, /src="data:image\/png;base64,/);
    assert.match(html, /default-src 'none'/);
    assert.match(html, /&lt;script&gt;alert/);
    assert.match(html, /&quot; onclick=&quot;alert/);
    assert.match(html, /<title>Prévia editorial privada · RoadMath<\/title>/);
    assert.doesNotMatch(html, /<script|<svg|<b>RoadMath/);

    run("--assist-request", "one", 1);
    const grant = { version: 1, candidateSha256, channel: "canal-isolado-de-teste", blindEvidence: "sem-gabarito",
      contextEvidence: "canal-cobre-procedencia", ...evidence };
    await json("assist", "one.grant", grant);
    run("--assist-request", "one", 1);
    await json("assist", "one.grant", { ...grant, assetEvidence: "autoriza-figura-no-canal" });
    const blindDecision = await read("normalization", "one");
    const marked = structuredClone(blindDecision);
    marked.candidate.alternatives[0].content.push({ kind: "text", text: "Resposta correta: A" });
    await json("normalization", "one", marked);
    const stagedItem = join(batch, "items", "one.json");
    const originalItem = await readFile(stagedItem);
    await rm(stagedItem);
    const [markedReceipt] = run("--normalize", "one");
    await json("assist", "one.grant", { ...grant, candidateSha256: markedReceipt.candidateSha256, assetEvidence: "autoriza-figura-no-canal" });
    run("--assist-request", "one", 1);
    await writeFile(stagedItem, originalItem);
    await json("normalization", "one", blindDecision);
    await json("assist", "one.grant", { ...grant, assetEvidence: "autoriza-figura-no-canal" });
    run("--compare-key", "one", 1);
    assert.equal(run("--assist-request", "one")[0].result, "request_ready");
    const request = await read("assist", "one.request");
    assert.deepEqual(Object.keys(request).sort(), [
      "alternatives", "candidateSha256", "images", "requestSha256", "statement", "support", "task", "version",
    ]);
    assert.doesNotMatch(JSON.stringify(request), /Conclusao reservada|correctAlternative|GABARITO|documentId|assetEvidence/i);
    const response = {
      version: 1, requestSha256: request.requestSha256, runRef: "fixture-revisao", outcome: "unique",
      alternativeId: "a", solution: [{ kind: "text", text: "Proposta simulada <script>alert(3)</script>." }],
      optionChecks: [{ id: "a", outcome: "correct", reason: "Hipótese simulada." },
        { id: "b", outcome: "incorrect", reason: "Hipótese simulada." }],
      taxonomy: { primarySubtopicId: "arithmetic_operations", secondarySubtopicIds: [], reason: "Operação básica." },
      difficulty: { scores: [0, 1, 1, 0, 1], reasons: Array(5).fill("Justificativa sintética."), level: "easy" },
      pending: [],
    };
    for (const bad of [
      { ...response, requestSha256: "0".repeat(64) },
      { ...response, accepted: true },
      { ...response, optionChecks: [...response.optionChecks, ...response.optionChecks] },
      { ...response, difficulty: { ...response.difficulty, level: "hard" } },
      { ...response, taxonomy: { ...response.taxonomy, primarySubtopicId: "id-inventado" } },
    ]) {
      await json("assist", "one.response", bad);
      run("--assist-receive", "one", 1);
    }
    await json("assist", "one.response", response);
    assert.equal(run("--assist-receive", "one")[0].result, "human_review");
    assert.equal(run("--preview", "one")[0].result, "preview_ready");
    const withSolution = await readFile(join(batch, "preview", "one.html"), "utf8");
    assert.match(withSolution, /Resolução independente · revisão humana pendente/);
    assert.match(withSolution, /Proposta simulada &lt;script&gt;/);
    assert.equal(run("--compare-key", "one")[0].comparison, "original_key_only");
    const peerDecision = await read("normalization", "peer");
    delete peerDecision.adaptation;
    peerDecision.kind = "faithful";
    await json("normalization", "peer", peerDecision);
    const [peerReceipt] = run("--normalize", "peer");
    peer.candidateSha256 = peerReceipt.candidateSha256;
    await json("assist", "peer.grant", { ...grant, candidateSha256: peer.candidateSha256, assetEvidence: "autoriza-figura-no-canal" });
    run("--assist-request", "peer");
    const peerRequest = await read("assist", "peer.request");
    await json("assist", "peer.response", { ...response, requestSha256: peerRequest.requestSha256,
      alternativeId: "b", optionChecks: response.optionChecks.map((check) => ({
        ...check, outcome: check.id === "b" ? "correct" : "incorrect",
      })) });
    assert.equal(run("--assist-receive", "peer")[0].result, "human_review");
    assert.equal(run("--compare-key", "peer")[0].comparison, "divergent");
    await rm(join(batch, "assist", "peer.grant.json"));
    await json("assist", "one.grant", { ...grant, assetEvidence: "autoriza-figura-no-canal", comparisonPeers: ["peer"] });
    run("--assist-context", "one", 1);
    await json("assist", "peer.grant", { ...grant, candidateSha256: peer.candidateSha256,
      channel: "outro-canal", assetEvidence: "autoriza-figura-no-canal" });
    run("--assist-context", "one", 1);
    await json("assist", "peer.grant", { ...grant, candidateSha256: peer.candidateSha256, assetEvidence: "autoriza-figura-no-canal" });
    assert.equal(run("--assist-context", "one")[0].result, "context_ready");
    const context = await read("assist", "one.context");
    assert.equal(context.peerRefs[0].kind, "same_content");
    assert.equal(context.peerRefs[0].content.candidateSha256, peer.candidateSha256);
    assert.doesNotMatch(JSON.stringify(context), /Conclusao reservada|GABARITO INTERNO/);
    const triage = { version: 1, requestSha256: context.requestSha256, runRef: "fixture-revisao",
      provenance: { original: null, obtained: "PDF sintético", evidence: ["ficha-pendente"] },
      candidates: [{ ref: context.peerRefs[0].ref, scope: "batch", relation: "equivalent",
        reason: "Mesmas expressões no enunciado.", evidence: ["comparacao-proposta"] }], pending: ["Confirmar procedência."] };
    await json("assist", "one.triage-response", { ...triage, candidates: [{ ...triage.candidates[0], ref: "0".repeat(64) }] });
    run("--assist-triage", "one", 1);
    await json("assist", "one.triage-response", triage);
    assert.equal(run("--assist-triage", "one")[0].result, "human_review");
    assert.equal((await read("assist", "one.triage")).reviewRequired, true);

    const accepted = await read("assist", "one.independent");
    const reviewed = { ...reviewedFixture("one"), occurrence: candidate.occurrence, statement: candidate.statement,
      alternatives: candidate.alternatives, support: { id: randomUUID(), sourceLabel: "Autoral",
        publicationAllowed: true, ...evidence, content: candidate.support },
      correctAlternativeId: "b", solution: [{ kind: "text", text: "Um dividido por dois é meio." }],
      assets: [{ ...image, visibility: "presentation", publicationAllowed: true, sourceLabel: "Autoral" }] };
    Object.assign(reviewed.review, {
      independentAlternativeId: accepted.response.alternativeId, independentEvidence: "one.independent",
      resolutionEvidence: "revisor-refez-a-divisao", officialEvidence: "gabarito-aplicavel-so-ao-original",
      duplicateEvidence: "one-representa-o-par-com-peer", previewEvidence: "one.html",
      difficultyScores: accepted.response.difficulty.scores,
    });
    await json("items", "one", reviewed);
    assert.equal(run("--dry-run", undefined, 1).find(({ itemId }) => itemId === "one").result, "failed");
    reviewed.source = { kind: "external_adapted", institution: "Equipe sintética", originalReference: "1",
      adaptation: { changes: adaptation.changes, evidence: adaptation.evidence }, publicationAllowed: true, ...evidence };
    await json("items", "one", reviewed);
    assert.equal(run("--dry-run").find(({ itemId }) => itemId === "one").result, "validated");
    run("--normalize", "one", 1);

    const checkpointPath = join(batch, "checkpoints", "one.json");
    await rename(checkpointPath, checkpointPath + ".saved");
    try {
      run("--preview", "one", 1);
      assert.equal(run("--dry-run", undefined, 1).find(({ itemId }) => itemId === "one").result, "failed");
    } finally {
      await rename(checkpointPath + ".saved", checkpointPath);
    }

    if (onReviewed) await onReviewed({ workspace: root, batchId, reviewed, imagePath: assetPath });

    // Removing the source authorization blocks the existing prepared package too.
    await rm(join(batch, "sources", "a-good.json"));
    run("--preview", "one", 1);
    assert.equal(run("--dry-run", undefined, 1).find(({ itemId }) => itemId === "one").result, "failed");
  } finally {
    await rm(assetPath, { force: true });
    await rm(batch, { recursive: true, force: true });
  }
}
