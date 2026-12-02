import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runBatch } from "../scripts/ingestion/batch.mts";
import { openLocalImporter } from "../scripts/ingestion/database.mts";
import { occurrenceFixture, reviewedFixture } from "./fixtures/ingestion.mjs";

const batchId = "pilot";
const versionId = "e6468dc6-3f48-4a7f-a8cd-05f5b4e764de";

async function batch(t) {
  const workspace = await mkdtemp(join(tmpdir(), "ensinamath-ingestion-"));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const directory = join(workspace, ".ingestion", batchId);
  const items = join(directory, "items");
  await mkdir(items, { recursive: true });
  const put = (name, value) => writeFile(join(items, `${name}.json`), JSON.stringify(value));
  return { workspace, batchId, directory, items, put };
}

test("dry run validates synthetic content and keeps metadata private without creating receipts", async (t) => {
  const run = await batch(t);
  await run.put("a", reviewedFixture());
  await run.put("b", { ...occurrenceFixture("item-2"),
    retention: { kind: "metadata_only", reason: "Fonte a conferir", reviewer: "editor" } });
  assert.deepEqual((await runBatch(run)).map(({ result }) => result), ["validated", "metadata_only"]);
  assert.deepEqual(await readdir(run.directory), ["items"]);
});

test("a partial batch persists sanitized receipts and retries without duplicating a prior success", async (t) => {
  const run = await batch(t);
  await run.put("a", reviewedFixture("item-1"));
  await run.put("b", reviewedFixture("item-2"));
  await run.put("c", { password: "never-print-me" });
  const stored = new Set();
  let interrupt = true;
  const importDraft = async (payload, batch, key) => {
    assert.equal(batch, batchId);
    if (interrupt && payload.reference === "item-2") throw new Error("secret-database-error");
    const result = stored.has(key) ? "reused" : "inserted";
    stored.add(key);
    return { result, questionId: key, versionId };
  };
  assert.deepEqual((await runBatch({ ...run, importDraft })).map(({ result }) => result), ["inserted", "failed", "failed"]);
  const receipts = join(run.directory, "receipts");
  assert.deepEqual(await readdir(receipts), ["a.json", "b.json", "c.json"]);
  const firstFailure = await readFile(join(receipts, "b.json"), "utf8");
  assert.equal(JSON.parse(firstFailure).error, "database_error");
  assert.doesNotMatch(firstFailure, /secret|password/i);
  interrupt = false;
  assert.deepEqual((await runBatch({ ...run, importDraft })).map(({ result }) => result), ["reused", "inserted", "failed"]);
  assert.equal(stored.size, 2);
});

test("a second writer cannot process a locked batch", async (t) => {
  const run = await batch(t);
  await run.put("a", reviewedFixture());
  let release;
  let entered;
  const inProgress = new Promise((resolve) => { entered = resolve; });
  const gate = new Promise((resolve) => { release = resolve; });
  const importDraft = async (_payload, _batch, key) => {
    entered();
    await gate;
    return { result: "inserted", questionId: key, versionId };
  };
  const first = runBatch({ ...run, importDraft });
  await inProgress;
  try {
    await assert.rejects(runBatch({ ...run, importDraft }), { code: "batch_locked" });
  } finally {
    release();
    await first;
  }
});

test("rejects unsafe batch names and directory junctions", async (t) => {
  const run = await batch(t);
  for (const name of ["../public", "CON", "C:outside", "spaces ", ".", "NUL"])
    await assert.rejects(runBatch({ ...run, batchId: name }), { code: "unsafe_path" });
  await symlink(run.directory, join(run.workspace, ".ingestion", "alias"), "junction");
  await assert.rejects(runBatch({ ...run, batchId: "alias" }), { code: "unsafe_path" });
});

test("a reviewed figure must resolve to private bytes with the declared hash and signature", async (t) => {
  const run = await batch(t);
  const item = reviewedFixture();
  const objectKey = `assets/${versionId}.png`;
  const assets = join(run.workspace, ".ingestion", "assets");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO9tJRcAAAAASUVORK5CYII=", "base64");
  item.statement.push({ kind: "image", assetId: versionId, alt: "Figura autoral de teste" });
  item.assets.push({ ...item.mathReview, publicationAllowed: true, id: versionId, visibility: "presentation",
    sourceLabel: "Fixture", objectKey, mimeType: "image/png", width: 1, height: 1,
    sha256: createHash("sha256").update(png).digest("hex") });
  await run.put("a", item);
  assert.equal((await runBatch(run))[0].error, "invalid_asset");
  await mkdir(assets);
  await writeFile(join(assets, `${versionId}.png`), png);
  assert.equal((await runBatch(run))[0].result, "validated");
  item.assets[0].width = 2;
  await run.put("a", item);
  assert.equal((await runBatch(run))[0].error, "invalid_asset");
  item.assets[0].width = 1;
  item.assets[0].sha256 = createHash("sha256").update(png.subarray(0, 8)).digest("hex");
  await run.put("a", item);
  await writeFile(join(assets, `${versionId}.png`), png.subarray(0, 8));
  assert.equal((await runBatch(run))[0].error, "invalid_asset");
  await writeFile(join(assets, `${versionId}.png`), "wrong bytes");
  assert.equal((await runBatch(run))[0].error, "invalid_asset");
});

test("rejects invalid destination before connection and hides supplied secrets", async () => {
  for (const database of ["postgres", "integration_abc?host=remote", "postgres://remote"])
    await assert.rejects(openLocalImporter({ database, cluster: "123", password: "f".repeat(64) }),
      { code: "invalid_destination", message: "invalid_destination" });
});

test("the executable rejects unexpected arguments and reads the password only from stdin", () => {
  const cli = fileURLToPath(new URL("../scripts/ingestion/cli.mts", import.meta.url));
  const result = spawnSync(process.execPath, [cli, "--apply", "pilot", "postgres://remote", "123"], {
    input: "f".repeat(64), encoding: "utf8", timeout: 5000,
  });
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /invalid_destination/);
  assert.doesNotMatch(result.stderr, /remote|f{64}/);
});
