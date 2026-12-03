import { createHash } from "node:crypto";
import { open, realpath } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { isUuid } from "../../features/daily-challenge/challenge-contracts.ts";
import type { DailyChallengeImageReference } from "../../features/daily-challenge/challenge-models.ts";

const extensions = new Map([
  ["image/png", "png"], ["image/jpeg", "jpg"], ["image/webp", "webp"], ["image/gif", "gif"],
]);
const maxAssetBytes = 1024 * 1024;

export async function resolveContentImage(
  { assetId, resource: { mimeType, width, height } }: DailyChallengeImageReference,
  env: Readonly<Record<string, string | undefined>> = process.env,
) {
  const directory = env.DAILY_CHALLENGE_ASSET_DIR;
  const extension = extensions.get(mimeType);
  if (!directory || !isAbsolute(directory) || !extension || !isUuid(assetId)) return null;

  try {
    const id = assetId.toLowerCase();
    const hashes: Record<string, unknown> = JSON.parse(env.DAILY_CHALLENGE_ASSET_HASHES ?? "{}");
    const hash = Object.hasOwn(hashes, id) ? hashes[id] : undefined;
    if (typeof hash !== "string" || !/^[a-f0-9]{64}$/.test(hash)) return null;

    // The private asset directory is mounted at runtime and must stay out of build tracing.
    const root = await realpath(/* turbopackIgnore: true */ directory);
    const path = join(/* turbopackIgnore: true */ root, `${id}.${extension}`);
    if (await realpath(/* turbopackIgnore: true */ path) !== path) return null;
    const file = await open(/* turbopackIgnore: true */ path, "r");
    try {
      const stat = await file.stat();
      // shortcut: inline up to 1 MiB per figure, use controlled streaming if larger assets are approved.
      if (!stat.isFile() || stat.size === 0 || stat.size > maxAssetBytes) return null;
      const { buffer, bytesRead } = await file.read(Buffer.alloc(stat.size), 0, stat.size, 0);
      if (bytesRead !== stat.size || createHash("sha256").update(buffer).digest("hex") !== hash) return null;
      return { src: `data:${mimeType};base64,${buffer.toString("base64")}`, width, height };
    } finally {
      await file.close();
    }
  } catch {
    return null;
  }
}
