import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import { join } from "node:path";
import { checkDirectory, checkName, maxPackageBytes, readPackage, readPrivateFile, runBatch } from "./batch.mts";
import { array, fields, isBatchName, matches, record } from "./contracts.mts";
import type { AuthorizedTarget, ImportSession } from "./database.mts";

const digest = /^[a-f0-9]{64}$/;

async function readPinned(path: string, hash: unknown, error: string) {
  try {
    const bytes = await readPrivateFile(path, maxPackageBytes);
    if (!matches(hash, digest) || createHash("sha256").update(bytes).digest("hex") !== hash) throw new Error(error);
    return record(readPackage(bytes));
  } catch {
    throw new Error(error);
  }
}

export async function runAuthorizedIngestion({ workspace, batchId, authorizationSha256, connect }: {
  workspace: string;
  batchId: string;
  authorizationSha256: string;
  connect: (target: AuthorizedTarget) => Promise<ImportSession>;
}) {
  checkName(batchId);
  const area = await checkDirectory(join(await realpath(workspace), ".ingestion"));
  const batch = await checkDirectory(join(area, batchId));
  const authorization = await readPinned(join(batch, "autorizacao-persistente.json"), authorizationSha256, "invalid_authorization");
  let target: AuthorizedTarget;
  try {
    fields(authorization, "version batchId manifestSha256 count target");
    const entry = record(authorization.target);
    fields(entry, "host port database cluster role");
    if (authorization.version !== 1 || authorization.batchId !== batchId ||
        !Number.isSafeInteger(authorization.count) || Number(authorization.count) <= 0 ||
        entry.host !== "127.0.0.1" || ![54322, 54323].includes(Number(entry.port)) ||
        typeof entry.port !== "number" || typeof entry.database !== "string" ||
        !matches(entry.cluster, /^[0-9]{1,20}$/) || entry.role !== "ensinamath_ingest") throw new Error();
    target = entry as AuthorizedTarget;
  } catch {
    throw new Error("invalid_authorization");
  }

  const manifest = await readPinned(join(batch, "manifesto-pacotes.json"), authorization.manifestSha256, "invalid_manifest");
  const authorizedFiles = new Map<string, string>();
  try {
    const items = array(manifest.items);
    if (manifest.version !== 1 || manifest.batch !== batchId || items.length !== authorization.count) throw new Error();
    for (const value of items) {
      const item = record(value);
      if (!isBatchName(item.id) || authorizedFiles.has(item.id) || !matches(item.packageSha256, digest)) throw new Error();
      authorizedFiles.set(item.id, item.packageSha256);
    }
  } catch {
    throw new Error("invalid_manifest");
  }
  const options = { workspace, batchId, authorizedFiles };
  const dryRun = await runBatch(options);
  const ingestKeys = new Set(dryRun.map(({ ingestKey }) => ingestKey));
  if (dryRun.length !== authorizedFiles.size || dryRun.some(({ result }) => result !== "validated") ||
      ingestKeys.size !== dryRun.length) {
    throw new Error("invalid_manifest");
  }
  const importer = await connect(target);
  try {
    return await runBatch({ ...options, importDraft: importer.importDraft });
  } finally {
    await importer.close();
  }
}
