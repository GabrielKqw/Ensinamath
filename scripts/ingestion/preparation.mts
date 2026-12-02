import { mkdir, readdir, realpath, rmdir } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import {
  checkDirectory, checkName, hasCode, maxPackageBytes, readPackage, readPrivateFile, readVerifiedAsset, writePrivateFile,
} from "./batch.mts";
import { digest, maxPdf, normalizeItem, parseExtractionSource, parseLocated, readPdf, segmentPdf } from "./extract.mts";
import {
  array, assetFile, blocks, evidence, fields, identifier, ingestKey, isBatchName, parseExtractedItem, record,
  requireValue, text, type Block, type ExtractedItemV1, type ReviewedItemV1,
} from "./contracts.mts";

type Candidate = NonNullable<ReturnType<typeof normalizeItem>["candidate"]>;
type PrivateAsset = ReturnType<typeof assetFile>;
type ExtractionStatus = "extracted" | "needs_review" | "metadata_only" | "failed" | "reused";
const version = "pdf-preparation-ranges-v1";
const checkpointLimit = 4 * 1024 * 1024;

export type PreparationArea = { area: string; batch: string; batchId: string };

export async function openPreparation(workspace: string, batchId: string): Promise<PreparationArea> {
  checkName(batchId);
  const area = await checkDirectory(join(await realpath(workspace), ".ingestion"));
  const batch = await checkDirectory(join(area, batchId));
  return { area, batch, batchId };
}

export async function withPreparation<T>(location: PreparationArea, operation: () => Promise<T>): Promise<T> {
  const lock = join(location.batch, "write.lock");
  await mkdir(lock, { mode: 0o700 }).catch((error: unknown) => {
    if (hasCode(error, "EEXIST")) throw new Error("batch_locked");
    throw error;
  });
  try {
    return await operation();
  } finally {
    await rmdir(lock);
  }
}

export async function directory(location: PreparationArea, name: string, create = false) {
  const path = join(location.batch, name);
  if (create) await mkdir(path, { recursive: true, mode: 0o700 });
  return checkDirectory(path);
}

export async function readJson(path: string, limit = maxPackageBytes) {
  return readPackage(await readPrivateFile(path, limit));
}

export async function optional<T>(read: Promise<T>) {
  try {
    return await read;
  } catch (error) {
    if (!hasCode(error, "ENOENT")) throw error;
  }
}

export async function writeJson(directory: string, name: string, value: unknown, limit = maxPackageBytes, exclusive = false) {
  const body = JSON.stringify(value) + "\n";
  requireValue(Buffer.byteLength(body) <= limit);
  await writePrivateFile(directory, name, body, exclusive);
}

async function readSource(sources: string, sourceId: string) {
  checkName(sourceId);
  const bytes = await readPrivateFile(join(sources, sourceId + ".json"), maxPackageBytes);
  return { sourceId, fingerprint: digest(version + "\n" + sourceId + "\n" + digest(bytes)),
    source: parseExtractionSource(readPackage(bytes)) };
}

function receipt(location: PreparationArea, sourceId: string, result: ExtractionStatus, itemId?: string, code?: string) {
  return { version: 1, batchId: location.batchId, sourceId, ...(itemId ? { itemId } : {}), result, ...(code ? { code } : {}) };
}

const extractionCodes = new Set(["extractor_unavailable", "extractor_cleanup_failed", "pdf_limit", "pdf_worker_failed", "source_mismatch"]);
function codeFor(error: unknown) {
  return error instanceof Error && extractionCodes.has(error.message) ? error.message : "invalid_source";
}

export async function runExtraction(location: PreparationArea) {
  const sources = await directory(location, "sources");
  const checkpoints = await directory(location, "checkpoints", true);
  const names = (await readdir(sources)).filter((name) => name.endsWith(".json")).sort();
  requireValue(names.length <= 300);
  const receipts: ReturnType<typeof receipt>[] = [];
  const jobs = [];
  const counts = new Map<string, number>();
  const identities = new Map<string, number>();
  for (const name of names) {
    const sourceId = name.slice(0, -5);
    if (!isBatchName(sourceId)) {
      receipts.push(receipt(location, "invalid", "failed", undefined, "invalid_source"));
      continue;
    }
    try {
      const job = await readSource(sources, sourceId);
      for (const item of job.source.items) {
        counts.set(item.itemId, (counts.get(item.itemId) ?? 0) + 1);
        const key = ingestKey(item.occurrence);
        identities.set(key, (identities.get(key) ?? 0) + 1);
      }
      jobs.push(job);
    } catch (error) {
      receipts.push(receipt(location, sourceId, "failed", undefined, codeFor(error)));
    }
  }
  for (const { sourceId, source, fingerprint } of jobs) {
    const items = source.items.filter((item) => {
      if (counts.get(item.itemId) === 1 && identities.get(ingestKey(item.occurrence)) === 1) return true;
      receipts.push(receipt(location, sourceId, "failed", item.itemId, "duplicate_occurrence"));
      return false;
    });
    if (items.length === 0) continue;
    const base = { version: 1, sourceId, fingerprint };
    const file = (id: string) => id + ".json";
    let segmented: ReturnType<typeof segmentPdf> | undefined;
    let workerError: string | undefined;
    let pdf: Buffer | undefined;
    if (source.pdf) {
      try {
        pdf = await readPrivateFile(join(sources, sourceId + ".pdf"), maxPdf);
        if (digest(pdf) !== source.pdf.sha256) throw new Error("source_mismatch");
      } catch (error) {
        for (const { itemId } of items) receipts.push(receipt(location, sourceId, "failed", itemId, codeFor(error)));
        continue;
      }
    }
    for (const item of items) {
      const { itemId, number } = item;
      try {
        const previous = await optional(readJson(join(checkpoints, file(itemId)), checkpointLimit));
        if (previous !== undefined) {
          const prior = record(previous);
          requireValue(prior.sourceId === sourceId);
          if (prior.fingerprint === fingerprint && prior.result !== "failed") {
            await readCheckpoint(location, itemId);
            receipts.push(receipt(location, sourceId, "reused", itemId));
            continue;
          }
        }
        if (!source.pdf || !pdf) {
          await writeJson(checkpoints, file(itemId), { ...base, result: "metadata_only" });
          receipts.push(receipt(location, sourceId, "metadata_only", itemId));
          continue;
        }
        if (workerError) throw new Error(workerError);
        if (!segmented) {
          try {
            segmented = segmentPdf(await readPdf(pdf, source.pdf.profile, source.pdf.readKeys),
              source.pdf.profile, source.pdf.retainSourceSolution);
          } catch (error) {
            workerError = codeFor(error);
            throw error;
          }
        }
        const normalized = normalizeItem(item, segmented, source.pdf.profile);
        const result = normalized.warnings.includes("page_error") ? "failed" :
          normalized.warnings.length ? "needs_review" : "extracted";
        if (source.pdf.readKeys && number !== null) {
          const keys = await directory(location, "keys", true);
          const answers = [...(segmented.official.get(number) ?? [])];
          await writeJson(keys, file(itemId), { version: 1, fingerprint, answers });
        }
        await writeJson(checkpoints, file(itemId), { ...base, result, ...normalized }, checkpointLimit);
        receipts.push(receipt(location, sourceId, result, itemId, result === "failed" ? "page_error" : undefined));
      } catch (error) {
        receipts.push(receipt(location, sourceId, "failed", itemId, codeFor(error)));
      }
    }
  }
  return receipts;
}

async function checkpointBytes(location: PreparationArea, itemId: string) {
  checkName(itemId);
  const path = join(await directory(location, "checkpoints"), itemId + ".json");
  return readPrivateFile(path, checkpointLimit);
}

export async function findCheckpoint(location: PreparationArea, itemId: string) {
  const bytes = await optional(checkpointBytes(location, itemId));
  if (bytes !== undefined) return parseCheckpoint(location, itemId, bytes);
  requireValue(!await optional(directory(location, "sources")) && !await optional(directory(location, "checkpoints")));
}

export async function readCheckpoint(location: PreparationArea, itemId: string) {
  return parseCheckpoint(location, itemId, await checkpointBytes(location, itemId));
}

async function parseCheckpoint(location: PreparationArea, itemId: string, bytes: Buffer) {
  const value = record(readPackage(bytes));
  requireValue(value.version === 1 && isBatchName(value.sourceId));
  const job = await readSource(await directory(location, "sources"), value.sourceId);
  const item = job.source.items.find((entry) => entry.itemId === itemId);
  requireValue(item && value.fingerprint === job.fingerprint);
  const base = { item, sourceId: value.sourceId, fingerprint: job.fingerprint, checkpointSha256: digest(bytes) };
  if (item.occurrence.retention.kind === "metadata_only") {
    fields(value, "version sourceId fingerprint result");
    requireValue(value.result === "metadata_only");
    return { ...base, candidate: undefined, readKeys: false, warnings: [], fragments: [], solution: undefined,
      result: value.result, expectedAlternatives: 0 };
  }
  fields(value, "version sourceId fingerprint result warnings fragments", "candidate solution");
  requireValue(value.result === "failed" || value.result === "needs_review" || value.result === "extracted");
  const candidate = value.candidate === undefined ? undefined : parseExtractedItem(value.candidate);
  if (candidate) requireValue(isDeepStrictEqual(candidate.occurrence, item.occurrence));
  const warnings = array(value.warnings).map((warning) => {
    requireValue(identifier(warning));
    return warning;
  });
  requireValue(value.result !== "extracted" || (candidate && warnings.length === 0));
  const fragments = parseLocated(value.fragments);
  requireValue(fragments.every(({ page }) => item.occurrence.pages?.includes(page)));
  requireValue(value.solution === undefined || job.source.pdf?.retainSourceSolution);
  return { ...base, candidate, readKeys: job.source.pdf?.readKeys === true, warnings, fragments,
    solution: value.solution, result: value.result, expectedAlternatives: job.source.pdf?.profile.expectedAlternatives ?? 0 };
}

export async function normalizedItem(location: PreparationArea, itemId: string, checkpoint: Awaited<ReturnType<typeof readCheckpoint>>) {
  requireValue(checkpoint.item.occurrence.retention.kind === "full" && checkpoint.result !== "failed");
  const decision = record(await readJson(join(await directory(location, "normalization"), itemId + ".json")));
  fields(decision, "version checkpointSha256 kind evidence reviewer reviewedAt", "candidate adaptation assets");
  requireValue(decision.version === 1 && decision.checkpointSha256 === checkpoint.checkpointSha256);
  evidence(decision);
  requireValue(decision.kind === "faithful" || decision.kind === "adapted");
  let adaptation: { changes: string; evidence: string } | undefined;
  if (decision.kind === "adapted") {
    const entry = record(decision.adaptation);
    fields(entry, "changes evidence reviewer reviewedAt");
    evidence(entry);
    requireValue(text(entry.changes) && entry.changes.length <= 4000 && identifier(entry.evidence) && decision.candidate !== undefined);
    adaptation = { changes: entry.changes, evidence: entry.evidence };
  } else {
    requireValue(decision.adaptation === undefined);
  }
  const candidate: Candidate | undefined = decision.candidate === undefined ? checkpoint.candidate :
    parseExtractedItem(decision.candidate);
  requireValue(candidate && isDeepStrictEqual(candidate.occurrence, checkpoint.item.occurrence) &&
    candidate.fragments.every(({ page }) => candidate.occurrence.pages?.includes(page)));
  requireValue((decision.kind === "adapted" || candidate.alternatives.length === checkpoint.expectedAlternatives) &&
    candidate.alternatives.every(({ id }, index) => id === "abcde"[index]));
  if (checkpoint.warnings.some((warning) => ["figure_review", "column_boundary", "out_of_scope", "missing_question",
    "alternative_order", "incomplete", "invalid_content", "repeated_question", "table_review"].includes(warning))) {
    requireValue(decision.candidate !== undefined);
  }
  const assets: PrivateAsset[] = [];
  for (const value of decision.assets === undefined ? [] : array(decision.assets)) {
    const asset = record(value);
    fields(asset, "id objectKey mimeType width height sha256 evidence reviewer reviewedAt");
    evidence(asset);
    assets.push(assetFile(asset));
  }
  const used = imageIds(candidate.statement, ...candidate.alternatives.map(({ content }) => content), candidate.support ?? []);
  requireValue(assets.length === used.size && new Set(assets.map(({ id }) => id)).size === used.size &&
    assets.every(({ id, width, height }) => used.has(id) && width * height <= 16_000_000));
  let bytes = 0;
  const images = new Map<string, string>();
  for (const asset of assets) {
    const image = await readVerifiedAsset(location.area, asset);
    bytes += image.length;
    requireValue(bytes <= 16 * 1024 * 1024);
    images.set(asset.id, "data:" + asset.mimeType + ";base64," + image.toString("base64"));
  }
  const candidateSha256 = digest(JSON.stringify({ candidate, assets, decision }));
  return { candidate, candidateSha256, assets, images, kind: decision.kind, adaptation };
}

export async function checkPreparedReview(location: PreparationArea, itemId: string, reviewed: ReviewedItemV1,
  checkpoint: Awaited<ReturnType<typeof readCheckpoint>>) {
  const { candidate, adaptation, assets } = await normalizedItem(location, itemId, checkpoint);
  requireValue(isDeepStrictEqual(candidate.occurrence, reviewed.occurrence) &&
    isDeepStrictEqual(blindContent(candidate), {
      statement: reviewed.statement, alternatives: reviewed.alternatives,
      ...(reviewed.support ? { support: reviewed.support.content } : {}),
    }));
  requireValue(adaptation ? reviewed.source.kind === "external_adapted" &&
    isDeepStrictEqual(reviewed.source.adaptation, adaptation) : reviewed.source.kind !== "external_adapted");
  requireValue(assets.every((asset) => reviewed.assets.some((entry) =>
    entry.id === asset.id && entry.sha256 === asset.sha256 && entry.mimeType === asset.mimeType &&
    entry.width === asset.width && entry.height === asset.height)));
}

export function imageIds(...groups: Block[][]) {
  return new Set(groups.flat().flatMap((block) => block.kind === "image" ? [block.assetId] : []));
}

export async function stageNormalization(location: PreparationArea, itemId: string) {
  const checkpoint = await readCheckpoint(location, itemId);
  const prepared = checkpoint.item.occurrence.retention.kind === "metadata_only" ?
    undefined : await normalizedItem(location, itemId, checkpoint);
  const normalized = prepared?.candidate ?? checkpoint.item.occurrence;
  const items = await directory(location, "items", true);
  const name = itemId + ".json";
  const previous = await optional(readJson(join(items, name)));
  if (previous === undefined) await writeJson(items, name, normalized, maxPackageBytes, true);
  else requireValue(JSON.stringify(previous) === JSON.stringify(normalized));
  return [{ itemId, result: previous === undefined ? "staged" : "reused",
    ...(prepared ? { candidateSha256: prepared.candidateSha256 } : {}) }];
}

export function previewSolution(solution: unknown) {
  if (solution === undefined) return;
  try {
    return blocks(solution);
  } catch {
    return;
  }
}

export function blindContent(candidate: ExtractedItemV1) {
  return { statement: candidate.statement, alternatives: candidate.alternatives,
    ...(candidate.support ? { support: candidate.support } : {}) };
}
