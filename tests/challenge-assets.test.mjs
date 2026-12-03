import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { resolveContentImage } from "../src/components/content/content-image-assets.ts";

test("only serves a registered image with matching bytes, MIME and opaque ID", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "ensinamath-assets-test-"));
  t.after(() => rm(directory, { recursive: true }));
  const assetId = "00000000-0000-0000-0000-000000000007";
  const bytes = Buffer.from("89504e470d0a1a0a", "hex");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const env = {
    DAILY_CHALLENGE_ASSET_DIR: directory,
    DAILY_CHALLENGE_ASSET_HASHES: JSON.stringify({ [assetId]: sha256 }),
  };
  const resource = { width: 320, height: 180, mimeType: "image/png", sourceLabel: "Crédito" };
  const asset = { kind: "image", alt: "Diagrama", assetId, resource };
  const path = join(directory, `${assetId}.png`);
  await writeFile(path, bytes);
  assert.deepEqual(await resolveContentImage(asset, env), {
    width: 320, height: 180, src: `data:image/png;base64,${bytes.toString("base64")}`,
  });
  assert.equal(await resolveContentImage({ ...asset, assetId: "../../secret" }, env), null);
  assert.equal(await resolveContentImage({ ...asset, resource: { ...resource, mimeType: "image/svg+xml" } }, env), null);
  assert.equal(await resolveContentImage(asset, { ...env, DAILY_CHALLENGE_ASSET_HASHES: "{}" }), null);
  await writeFile(path, Buffer.alloc(1024 * 1024 + 1));
  assert.equal(await resolveContentImage(asset, env), null);
  await writeFile(path, Buffer.concat([bytes, Buffer.from("alterado")]));
  assert.equal(await resolveContentImage(asset, env), null);
});
