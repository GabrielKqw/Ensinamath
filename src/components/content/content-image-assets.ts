import { createHash } from "node:crypto";
import { open, realpath } from "node:fs/promises";
import { get as httpGet, type IncomingMessage } from "node:http";
import { get as httpsGet } from "node:https";
import { isAbsolute, join } from "node:path";
import { isUuid } from "../../features/daily-challenge/challenge-contracts.ts";
import type { DailyChallengeImageReference } from "../../features/daily-challenge/challenge-models.ts";

const extensions = new Map([
  ["image/png", "png"], ["image/jpeg", "jpg"], ["image/webp", "webp"], ["image/gif", "gif"],
]);
const maxAssetBytes = 1024 * 1024;
type AssetEnvironment = Readonly<Record<string, string | undefined>>;

function getAssetEntry(json: string | undefined, id: string): unknown {
  const entries: unknown = JSON.parse(json ?? "{}");
  return entries && typeof entries === "object" && !Array.isArray(entries) && Object.hasOwn(entries, id)
    ? (entries as Record<string, unknown>)[id]
    : undefined;
}

function hasImageSignature(bytes: Buffer, extension: string): boolean {
  const tag = (start: number, end: number) => bytes.toString("latin1", start, end);
  switch (extension) {
    case "png":
      return bytes.length >= 45 &&
        bytes.subarray(0, 16).toString("hex") === "89504e470d0a1a0a0000000d49484452" &&
        tag(bytes.length - 8, bytes.length - 4) === "IEND";
    case "jpg":
      return bytes.length >= 5 && bytes.subarray(0, 3).toString("hex") === "ffd8ff" &&
        bytes.readUInt16BE(bytes.length - 2) === 0xffd9;
    case "gif":
      return bytes.length >= 14 && ["GIF87a", "GIF89a"].includes(tag(0, 6)) && bytes.at(-1) === 0x3b;
    case "webp":
      return bytes.length >= 20 && tag(0, 4) === "RIFF" && bytes.readUInt32LE(4) + 8 === bytes.length &&
        tag(8, 12) === "WEBP" && ["VP8 ", "VP8L", "VP8X"].includes(tag(12, 16));
    default:
      return false;
  }
}

async function readStorageImage(origin: string, env: AssetEnvironment, id: string, extension: string, mimeType: string) {
  const url = new URL(origin);
  const local = env.VERCEL !== "1" && url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  const bucket = env.DAILY_CHALLENGE_STORAGE_BUCKET;
  const token = getAssetEntry(env.DAILY_CHALLENGE_STORAGE_TOKENS, id);
  if ((!local && url.protocol !== "https:") || url.username || url.password || url.pathname !== "/" ||
      url.search || url.hash || !bucket || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(bucket) ||
      typeof token !== "string" || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return null;

  // Supabase authenticates the token. An edge cache can still serve a copy after expiry.
  const claims: { exp?: unknown } | null = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
  if (typeof claims?.exp !== "number" || !Number.isSafeInteger(claims.exp) || claims.exp <= Date.now() / 1000) return null;

  url.pathname = `/storage/v1/object/sign/${bucket}/${id}.${extension}`;
  url.searchParams.set("token", token);
  // Native HTTP avoids redirects, framework caching and Next.js fetch traces containing the signed URL.
  const get = local ? httpGet : httpsGet;
  const options = { signal: AbortSignal.timeout(5000), rejectUnauthorized: true, headers: { "Cache-Control": "no-store" } };
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    get(url, options, resolve).on("error", reject);
  });
  try {
    const { "content-type": type, "content-length": declared, "content-encoding": encoding } = response.headers;
    if (response.statusCode !== 200 || type?.split(";", 1)[0].trim().toLowerCase() !== mimeType ||
        (encoding && encoding.toLowerCase() !== "identity") ||
        (declared !== undefined && (Number(declared) <= 0 || Number(declared) > maxAssetBytes))) return null;

    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of response) {
      size += chunk.length;
      if (size > maxAssetBytes) return null;
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks, size);
    return hasImageSignature(bytes, extension) ? bytes : null;
  } finally {
    response.destroy();
  }
}

async function readLocalImage(directory: string | undefined, id: string, extension: string) {
  if (!directory || !isAbsolute(directory)) return null;

  // The private asset directory is mounted at runtime and must stay out of build tracing.
  const root = await realpath(/* turbopackIgnore: true */ directory);
  const path = join(/* turbopackIgnore: true */ root, `${id}.${extension}`);
  if (await realpath(/* turbopackIgnore: true */ path) !== path) return null;
  const file = await open(/* turbopackIgnore: true */ path, "r");
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size === 0 || stat.size > maxAssetBytes) return null;
    const { buffer, bytesRead } = await file.read(Buffer.alloc(stat.size), 0, stat.size, 0);
    return bytesRead === stat.size ? buffer : null;
  } finally {
    await file.close();
  }
}

export async function resolveContentImage(
  { assetId, resource: { mimeType, width, height } }: DailyChallengeImageReference,
  env: AssetEnvironment = process.env,
) {
  const extension = extensions.get(mimeType);
  if (!extension || !isUuid(assetId)) return null;

  try {
    const id = assetId.toLowerCase();
    const hash = getAssetEntry(env.DAILY_CHALLENGE_ASSET_HASHES, id);
    if (typeof hash !== "string" || !/^[a-f0-9]{64}$/.test(hash)) return null;

    const storageUrl = env.DAILY_CHALLENGE_STORAGE_URL;
    const bytes = storageUrl
      ? await readStorageImage(storageUrl, env, id, extension, mimeType)
      : await readLocalImage(env.DAILY_CHALLENGE_ASSET_DIR, id, extension);
    if (!bytes || createHash("sha256").update(bytes).digest("hex") !== hash) return null;

    // shortcut: inline up to 1 MiB per figure, use controlled streaming if larger assets are approved.
    return { src: `data:${mimeType};base64,${bytes.toString("base64")}`, width, height };
  } catch {
    return null;
  }
}
