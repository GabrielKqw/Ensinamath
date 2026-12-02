import { readdir } from "node:fs/promises";
import { join } from "node:path";
import {
  blindContent, directory, imageIds, normalizedItem, optional, readCheckpoint, readJson, writeJson, type PreparationArea,
} from "./preparation.mts";
import { array, blocks, checkTaxonomy, evidence, fields, identifier, isBatchName, matches, record, requireValue,
  scoreDifficulty, text, type ExtractedItemV1 } from "./contracts.mts";
import { digest, digestPattern } from "./extract.mts";

const alternativeId = /^[a-e]$/;

function narrative(value: unknown, max = 4000): asserts value is string {
  requireValue(text(value) && value.length <= max);
}

function pending(value: unknown) {
  const entries = array(value);
  requireValue(entries.length <= 30);
  for (const entry of entries) narrative(entry, 1000);
  return entries as string[];
}

async function authorization(location: PreparationArea, itemId: string) {
  const checkpoint = await readCheckpoint(location, itemId);
  const normalized = await normalizedItem(location, itemId, checkpoint);
  const folder = await directory(location, "assist");
  const grant = record(await readJson(join(folder, itemId + ".grant.json")));
  fields(grant, "version candidateSha256 channel blindEvidence evidence reviewer reviewedAt",
    "assetEvidence contextEvidence comparisonPeers");
  requireValue(grant.version === 1 && grant.candidateSha256 === normalized.candidateSha256 &&
    identifier(grant.channel) && identifier(grant.blindEvidence));
  evidence(grant);
  if (normalized.assets.length > 0 || grant.assetEvidence !== undefined) requireValue(identifier(grant.assetEvidence));
  if (grant.contextEvidence !== undefined) requireValue(identifier(grant.contextEvidence));
  const comparisonPeers = grant.comparisonPeers === undefined ? [] : array(grant.comparisonPeers);
  requireValue(comparisonPeers.length <= 10 && comparisonPeers.every(isBatchName) &&
    new Set(comparisonPeers).size === comparisonPeers.length && !comparisonPeers.includes(itemId));
  return { checkpoint, normalized, folder, grant, comparisonPeers };
}

type Authorized = Awaited<ReturnType<typeof authorization>>;
const answerLabel = /^\s*(?:gabarito|resposta correta|alternativa correta|resolucao|solucao)(?:\s*[:=]|\s*$)/imu;
const choiceMark = /(?:^|\s)[\u2713\u2714\u2611\u2705](?:\s|$)/u;

function presentation({ normalized }: Authorized) {
  const candidate = normalized.candidate;
  for (const block of [candidate.statement, candidate.support ?? [], ...candidate.alternatives.map(({ content }) => content)].flat()) {
    const lines = block.kind === "text" ? [block.text] : block.kind === "math" ? [block.latex] :
      block.kind === "table" ? [...block.headers, ...block.rows.flat()] : [block.alt, block.caption ?? ""];
    requireValue(lines.every((line) => !answerLabel.test(line.normalize("NFKD").replace(/\p{M}/gu, "")) && !choiceMark.test(line)));
  }
  return {
    candidateSha256: normalized.candidateSha256,
    ...blindContent(candidate),
    ...(normalized.assets.length ? { images: Object.fromEntries(normalized.images) } : {}),
  };
}

function requestFor(auth: Authorized) {
  return { version: 1, task: "independent_solution", ...presentation(auth) };
}

function envelope<T extends { version: number }>(input: T) {
  return { ...input, requestSha256: digest(JSON.stringify(input)) };
}

export function parseIndependent(value: unknown, requestSha256: string, candidate: ExtractedItemV1) {
  const reply = record(value);
  fields(reply, "version requestSha256 runRef outcome alternativeId solution optionChecks taxonomy difficulty pending");
  requireValue(reply.version === 1 && reply.requestSha256 === requestSha256 && identifier(reply.runRef));
  requireValue(reply.outcome === "unique" || reply.outcome === "ambiguous" || reply.outcome === "unsolved");
  const alternatives = new Set(candidate.alternatives.map(({ id }) => id));
  requireValue(reply.outcome === "unique" ? typeof reply.alternativeId === "string" && alternatives.has(reply.alternativeId) :
    reply.alternativeId === null);
  const solution = blocks(reply.solution);
  requireValue(imageIds(solution).size === 0);
  const checks = array(reply.optionChecks).map((value) => {
    const check = record(value);
    fields(check, "id outcome reason");
    requireValue(typeof check.id === "string" && alternatives.has(check.id) &&
      (check.outcome === "correct" || check.outcome === "incorrect" || check.outcome === "uncertain"));
    narrative(check.reason);
    return { id: check.id, outcome: check.outcome, reason: check.reason };
  });
  requireValue(checks.length === alternatives.size && new Set(checks.map(({ id }) => id)).size === alternatives.size);
  const correct = checks.filter(({ outcome }) => outcome === "correct");
  if (reply.outcome === "unique") requireValue(correct.length === 1 && correct[0].id === reply.alternativeId &&
    checks.every(({ outcome }) => outcome !== "uncertain"));
  else requireValue(reply.outcome === "ambiguous" ? correct.length > 1 || checks.some(({ outcome }) => outcome === "uncertain") :
    correct.length === 0);
  const taxonomy = record(reply.taxonomy);
  fields(taxonomy, "primarySubtopicId secondarySubtopicIds reason");
  checkTaxonomy(taxonomy.primarySubtopicId, taxonomy.secondarySubtopicIds);
  narrative(taxonomy.reason);
  const rubric = record(reply.difficulty);
  fields(rubric, "scores reasons level");
  const calculated = scoreDifficulty(rubric.scores);
  requireValue(rubric.level === calculated.difficulty);
  const reasons = array(rubric.reasons);
  requireValue(reasons.length === 5);
  for (const reason of reasons) narrative(reason);
  const pendings = pending(reply.pending);
  requireValue(reply.outcome === "unique" || pendings.length > 0);
  return { reply, pending: pendings, difficulty: calculated, outcome: reply.outcome, alternativeId: reply.alternativeId };
}

async function acceptedIndependence(auth: Authorized, itemId: string) {
  const request = envelope(requestFor(auth));
  const stored = record(await readJson(join(auth.folder, itemId + ".independent.json")));
  fields(stored, "version candidateSha256 response reviewRequired");
  requireValue(stored.version === 1 && stored.candidateSha256 === auth.normalized.candidateSha256 && stored.reviewRequired === true);
  const parsed = parseIndependent(stored.response, request.requestSha256, auth.normalized.candidate);
  return { ...parsed, sha256: digest(JSON.stringify(stored)) };
}

// Preserve math signs and option identifiers. Exact matches are leads for human triage.
function stemFingerprint(candidate: ExtractedItemV1) {
  return digest(JSON.stringify([candidate.statement, candidate.support ?? []]));
}

async function duplicateCandidates(location: PreparationArea, itemId: string, current: ExtractedItemV1) {
  const items = await optional(directory(location, "items"));
  if (!items) return [];
  const found: { itemId: string; kind: "same_content" | "same_statement" }[] = [];
  const files = (await readdir(items)).sort();
  requireValue(files.length <= 1000);
  const stem = stemFingerprint(current);
  for (const name of files) {
    if (found.length >= 30) break;
    const peer = name.endsWith(".json") ? name.slice(0, -5) : "";
    if (!isBatchName(peer) || peer === itemId) continue;
    try {
      const checkpoint = await readCheckpoint(location, peer);
      const { candidate } = await normalizedItem(location, peer, checkpoint);
      if (stemFingerprint(candidate) !== stem) continue;
      const optionContents = (value: ExtractedItemV1) => JSON.stringify(value.alternatives.map(({ content }) =>
        JSON.stringify(content)).sort());
      found.push({ itemId: peer, kind: optionContents(candidate) === optionContents(current) ? "same_content" : "same_statement" });
    } catch {
      // Invalid or unauthorized peers never enter the candidate list.
    }
  }
  return found;
}

async function contextFor(location: PreparationArea, itemId: string, auth: Authorized) {
  requireValue(identifier(auth.grant.contextEvidence));
  const { sha256 } = await acceptedIndependence(auth, itemId);
  const { occurrence, attribution } = auth.checkpoint.item;
  const peers = new Map<string, {
    kind: "same_content" | "same_statement" | "selected"; content?: ReturnType<typeof presentation>;
  }>();
  for (const peer of await duplicateCandidates(location, itemId, auth.normalized.candidate)) {
    peers.set(peer.itemId, { kind: peer.kind });
  }
  for (const peerId of auth.comparisonPeers) {
    const peer = await authorization(location, peerId);
    requireValue(peer.grant.channel === auth.grant.channel && identifier(peer.grant.contextEvidence));
    peers.set(peerId, { kind: peers.get(peerId)?.kind ?? "selected", content: presentation(peer) });
  }
  const ref = (id: string) => digest(auth.normalized.candidateSha256 + "\n" + id);
  const peerRefs = [...peers].map(([id, { kind, content }]) => ({ ref: ref(id), kind, ...(content ? { content } : {}) }));
  return { peers, input: envelope({
    version: 1, task: "editorial_triage", independentSha256: sha256,
    attribution, occurrence: { documentId: occurrence.documentId, edition: occurrence.edition,
      reference: occurrence.reference, pages: occurrence.pages },
    peerRefs, ...presentation(auth),
  }) };
}

function parseTriage(value: unknown, context: Awaited<ReturnType<typeof contextFor>>) {
  const reply = record(value);
  fields(reply, "version requestSha256 runRef provenance candidates pending");
  requireValue(reply.version === 1 && reply.requestSha256 === context.input.requestSha256 && identifier(reply.runRef));
  const provenance = record(reply.provenance);
  fields(provenance, "original obtained evidence");
  for (const value of [provenance.original, provenance.obtained]) {
    if (value !== null) narrative(value);
  }
  const references = pending(provenance.evidence);
  requireValue((provenance.original === null && provenance.obtained === null) || references.length > 0);
  const candidates = array(reply.candidates);
  requireValue(candidates.length <= 30);
  const refs = new Set<string>();
  for (const value of candidates) {
    const suggestion = record(value);
    fields(suggestion, "ref scope relation reason evidence");
    requireValue(identifier(suggestion.ref) && !refs.has(suggestion.ref) &&
      (suggestion.scope === "batch" ? matches(suggestion.ref, digestPattern) &&
        context.input.peerRefs.some(({ ref }) => ref === suggestion.ref) : suggestion.scope === "external") &&
      (suggestion.relation === "duplicate" || suggestion.relation === "equivalent" || suggestion.relation === "uncertain"));
    narrative(suggestion.reason);
    requireValue(pending(suggestion.evidence).length > 0);
    refs.add(suggestion.ref);
  }
  const pendings = pending(reply.pending);
  requireValue((provenance.original !== null && provenance.obtained !== null) || pendings.length > 0);
  return reply;
}

export async function runAssistance(location: PreparationArea, itemId: string, mode: string) {
  const auth = await authorization(location, itemId);
  const { folder, normalized } = auth;
  const file = (suffix: string) => itemId + "." + suffix + ".json";
  let result: Record<string, unknown> = { itemId };
  if (mode === "--assist-request") {
    await writeJson(folder, file("request"), envelope(requestFor(auth)), 24 * 1024 * 1024);
    result = { ...result, result: "request_ready" };
  } else if (mode === "--assist-receive") {
    const request = envelope(requestFor(auth));
    const issued = await readJson(join(folder, file("request")), 24 * 1024 * 1024);
    requireValue(JSON.stringify(issued) === JSON.stringify(request));
    const response = await readJson(join(folder, file("response")));
    const parsed = parseIndependent(response, request.requestSha256, normalized.candidate);
    const accepted = { version: 1, candidateSha256: normalized.candidateSha256, response, reviewRequired: true };
    const existing = await optional(readJson(join(folder, file("independent"))));
    if (existing === undefined) await writeJson(folder, file("independent"), accepted, undefined, true);
    else requireValue(JSON.stringify(existing) === JSON.stringify(accepted));
    result = { ...result, result: "human_review", individual: parsed.outcome !== "unique" || parsed.pending.length > 0 };
  } else if (mode === "--assist-context" || mode === "--assist-triage") {
    const context = await contextFor(location, itemId, auth);
    if (mode === "--assist-context") {
      await writeJson(folder, file("context"), context.input, 24 * 1024 * 1024);
      result = { ...result, result: "context_ready" };
    } else {
      const issued = await readJson(join(folder, file("context")), 24 * 1024 * 1024);
      requireValue(JSON.stringify(issued) === JSON.stringify(context.input));
      const response = parseTriage(await readJson(join(folder, file("triage-response"))), context);
      await writeJson(folder, file("triage"), { version: 1, response,
        localCandidates: [...context.peers].map(([id, { kind }]) => ({ itemId: id, kind })), reviewRequired: true });
      result = { ...result, result: "human_review" };
    }
  } else {
    requireValue(mode === "--compare-key");
    const independent = await acceptedIndependence(auth, itemId);
    const { checkpoint } = auth;
    let comparison = "not_authorized";
    if (checkpoint.readKeys) {
      const keys = record(await readJson(join(await directory(location, "keys"), itemId + ".json")));
      fields(keys, "version fingerprint answers");
      requireValue(keys.version === 1 && keys.fingerprint === checkpoint.fingerprint);
      const values = array(keys.answers);
      requireValue(values.length <= 5 && new Set(values).size === values.length && values.every((id) => matches(id, alternativeId)));
      comparison = values.length === 0 ? "not_found" : normalized.kind === "adapted" ? "original_key_only" : values.length > 1 ||
        !normalized.candidate.alternatives.some(({ id }) => id === values[0]) ? "uncertain_key" :
        independent.outcome !== "unique" ? "inconclusive" : values[0] === independent.alternativeId ? "matched" : "divergent";
    }
    await writeJson(folder, file("comparison"), { version: 1, comparison, independentSha256: independent.sha256,
      checkpointSha256: checkpoint.checkpointSha256, reviewRequired: true });
    result = { ...result, result: "human_review", comparison };
  }
  return [result];
}

export async function independentSolution(location: PreparationArea, itemId: string) {
  const folder = await optional(directory(location, "assist"));
  if (!folder || await optional(readJson(join(folder, itemId + ".independent.json"))) === undefined) return;
  const accepted = await acceptedIndependence(await authorization(location, itemId), itemId);
  return blocks(accepted.reply.solution);
}
