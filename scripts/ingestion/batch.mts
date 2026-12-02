import { createHash, randomUUID } from "node:crypto";
import { link, lstat, mkdir, open, readdir, realpath, rename, rmdir, unlink } from "node:fs/promises";
import { join } from "node:path";
import {
  assetFile, IngestionError, ingestKey, isBatchName, parseExtractedItem, parseImportReceipt, parseOccurrence,
  parseReviewedItem, toImportPayload, type ImportReceiptV1,
} from "./contracts.mts";

export type ImportDraft = (payload: ReturnType<typeof toImportPayload>, batchId: string, key: string) => Promise<{
  result: "inserted" | "reused";
  questionId: string;
  versionId: string;
}>;

export const maxPackageBytes = 2 * 1024 * 1024;
const maxAssetBytes = 16 * 1024 * 1024;

export function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}

export function checkName(name: string) {
  if (!isBatchName(name)) throw new IngestionError("unsafe_path");
}

export async function checkDirectory(path: string) {
  if (!(await lstat(path)).isDirectory() || await realpath(path) !== path) throw new IngestionError("unsafe_path");
  return path;
}

export async function readPrivateFile(path: string, limit: number) {
  const before = await lstat(path);
  if (!before.isFile() || before.nlink !== 1 || await realpath(path) !== path) throw new IngestionError("unsafe_path");
  if (before.size > limit) throw new IngestionError("invalid_package");
  const handle = await open(path, "r");
  try {
    const current = await handle.stat();
    if (current.dev !== before.dev || current.ino !== before.ino || current.nlink !== 1) throw new IngestionError("unsafe_path");
    const buffer = Buffer.alloc(Math.min(current.size, limit) + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead !== current.size || current.size > limit) throw new IngestionError("invalid_package");
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

export async function writePrivateFile(directory: string, name: string, data: string, exclusive = false) {
  await checkDirectory(directory);
  const temporary = join(directory, `${randomUUID()}.tmp`);
  const handle = await open(temporary, "wx", 0o600);
  try {
    try {
      await handle.writeFile(data, "utf8");
      await handle.sync();
    } finally {
      await handle.close();
    }
    if (exclusive) {
      // Avoid replacing an independently edited editorial package.
      await link(temporary, join(directory, name));
    } else {
      await rename(temporary, join(directory, name));
    }
  } catch (error) {
    await unlink(temporary);
    throw error;
  }
  if (exclusive) await unlink(temporary);
}

export function readPackage(bytes: Buffer): unknown {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new IngestionError("invalid_package");
  }
}

function jpegDimensions(bytes: Buffer): [number, number] | undefined {
  if (bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) return;
  for (let offset = 2; offset + 4 <= bytes.length;) {
    if (bytes[offset++] !== 0xff) return;
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xda || marker === 0xd9 || offset + 2 > bytes.length) return;
    const size = bytes.readUInt16BE(offset);
    if (size < 2 || offset + size > bytes.length) return;
    // SOF markers carry the dimensions. DHT, JPG and DAC use other segment formats.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (size < 8) return;
      return [bytes.readUInt16BE(offset + 5), bytes.readUInt16BE(offset + 3)];
    }
    offset += size;
  }
}

function imageDimensions(bytes: Buffer, mimeType: string): [number, number] | undefined {
  if (bytes.length < 24) return;
  if (mimeType === "image/jpeg") return jpegDimensions(bytes);
  if (mimeType === "image/png") {
    if (bytes.length < 45 || !bytes.subarray(0, 16).equals(Buffer.from("89504e470d0a1a0a0000000d49484452", "hex")) ||
        bytes.toString("ascii", bytes.length - 8, bytes.length - 4) !== "IEND") return;
    return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  }
  if (bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.readUInt32LE(4) + 8 !== bytes.length ||
      bytes.toString("ascii", 8, 12) !== "WEBP") return;
  const size = bytes.readUInt32LE(16);
  if (size + 20 > bytes.length) return;
  switch (bytes.toString("ascii", 12, 16)) {
    case "VP8X":
      if (size === 10) return [1 + bytes.readUIntLE(24, 3), 1 + bytes.readUIntLE(27, 3)];
      break;
    case "VP8L":
      if (size >= 5 && bytes[20] === 0x2f) {
        const dimensions = bytes.readUInt32LE(21);
        return [1 + (dimensions & 0x3fff), 1 + ((dimensions >>> 14) & 0x3fff)];
      }
      break;
    case "VP8 ":
      if (size >= 10 && bytes.subarray(23, 26).equals(Buffer.from("9d012a", "hex"))) {
        return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
      }
      break;
  }
}

export async function readVerifiedAsset(area: string, asset: ReturnType<typeof assetFile>) {
  try {
    const directory = await checkDirectory(join(area, "assets"));
    // The contract limits objectKey to assets/<uuid>.<extension>.
    const bytes = await readPrivateFile(join(directory, asset.objectKey.slice("assets/".length)), maxAssetBytes);
    const dimensions = imageDimensions(bytes, asset.mimeType);
    if (dimensions?.[0] !== asset.width || dimensions[1] !== asset.height ||
        createHash("sha256").update(bytes).digest("hex") !== asset.sha256) throw new IngestionError("invalid_asset");
    return bytes;
  } catch (error) {
    if (error instanceof IngestionError && error.code === "unsafe_path") throw error;
    throw new IngestionError("invalid_asset");
  }
}

async function processItem(area: string, path: string, batchId: string, itemId: string, importDraft?: ImportDraft, authorizedBytes?: Buffer) {
  const envelope = { version: 1, batchId, itemId };
  let key: string | undefined;
  try {
    const { findCheckpoint, checkPreparedReview } = await import("./preparation.mts");
    const location = { area, batch: join(area, batchId), batchId };
    const checkpoint = await findCheckpoint(location, itemId);
    if (checkpoint?.item.occurrence.retention.kind === "metadata_only") {
      return parseImportReceipt({ ...envelope, ingestKey: ingestKey(checkpoint.item.occurrence), result: "metadata_only" });
    }
    const raw = readPackage(authorizedBytes ?? await readPrivateFile(path, maxPackageBytes));
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new IngestionError("invalid_package");
    if ("retention" in raw) {
      const occurrence = parseOccurrence(raw);
      key = ingestKey(occurrence);
      if (occurrence.retention.kind === "metadata_only") {
        return parseImportReceipt({ ...envelope, ingestKey: key, result: "metadata_only" });
      }
      if (importDraft) throw new IngestionError("invalid_package");
    } else if (!importDraft && !("review" in raw)) {
      key = ingestKey(parseExtractedItem(raw).occurrence);
    } else {
      const reviewed = parseReviewedItem(raw);
      if (checkpoint) await checkPreparedReview(location, itemId, reviewed, checkpoint);
      key = ingestKey(reviewed.occurrence);
      const payload = toImportPayload(reviewed);
      for (const asset of payload.assets) await readVerifiedAsset(area, asset);
      if (importDraft) {
        let outcome;
        try {
          outcome = await importDraft(payload, batchId, key);
        } catch (error) {
          if (error instanceof IngestionError) throw error;
          throw new IngestionError("database_error");
        }
        return parseImportReceipt({ ...envelope, ingestKey: key, ...outcome });
      }
    }
    return parseImportReceipt({ ...envelope, ingestKey: key, result: "validated" });
  } catch (error) {
    const code = error instanceof IngestionError ? error.code : "invalid_package";
    return parseImportReceipt({ ...envelope, ...(key ? { ingestKey: key } : {}), result: "failed", error: code });
  }
}

export async function runBatch({ workspace, batchId, importDraft, authorizedFiles }: {
  workspace: string;
  batchId: string;
  importDraft?: ImportDraft;
  authorizedFiles?: ReadonlyMap<string, string>;
}): Promise<ImportReceiptV1[]> {
  checkName(batchId);
  const area = await checkDirectory(join(await realpath(workspace), ".ingestion"));
  const batch = await checkDirectory(join(area, batchId));
  const items = await checkDirectory(join(batch, "items"));
  const lock = join(batch, "write.lock");
  if (importDraft) {
    try {
      await mkdir(lock, { mode: 0o700 });
    } catch (error) {
      if (hasCode(error, "EEXIST")) throw Object.assign(new Error("batch_locked"), { code: "batch_locked" });
      throw error;
    }
  }
  try {
    const names = (await readdir(items)).sort();
    const itemIds = names.map((name) => {
      if (!name.endsWith(".json")) throw new IngestionError("unsafe_path");
      const itemId = name.slice(0, -5);
      checkName(itemId);
      return itemId;
    });
    const authorizedBytes = new Map<string, Buffer>();
    if (authorizedFiles) {
      if (itemIds.length !== authorizedFiles.size) throw new Error("invalid_manifest");
      for (const itemId of itemIds) {
        const bytes = await readPrivateFile(join(items, `${itemId}.json`), maxPackageBytes);
        if (createHash("sha256").update(bytes).digest("hex") !== authorizedFiles.get(itemId)) {
          throw new Error("invalid_manifest");
        }
        // Authorize the bytes that will actually be parsed, even if a file changes during the run.
        parseReviewedItem(readPackage(bytes));
        authorizedBytes.set(itemId, bytes);
      }
    }
    const receipts = join(batch, authorizedFiles ? "receipts-persistentes" : "receipts");
    if (importDraft) {
      await mkdir(receipts, { recursive: true, mode: 0o700 });
      await checkDirectory(receipts);
    }
    const results: ImportReceiptV1[] = [];
    for (const itemId of itemIds) {
      await checkDirectory(items);
      const receipt = await processItem(area, join(items, `${itemId}.json`), batchId, itemId, importDraft, authorizedBytes.get(itemId));
      if (authorizedFiles && receipt.result === "metadata_only") throw new Error("invalid_manifest");
      // Reconcile successful checkpoints against PostgreSQL too, including after an uncertain COMMIT.
      if (importDraft) await writePrivateFile(receipts, `${itemId}.json`, `${JSON.stringify(receipt)}\n`);
      results.push(receipt);
      if (authorizedFiles && receipt.result === "failed") break;
    }
    return results;
  } finally {
    if (importDraft) await rmdir(lock);
  }
}
