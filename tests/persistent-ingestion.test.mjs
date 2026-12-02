import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { runAuthorizedIngestion } from "../scripts/ingestion/persistent.mts";
import { ingestKey, toImportPayload } from "../scripts/ingestion/contracts.mts";
import { reviewedFixture } from "./fixtures/ingestion.mjs";

const sha = (value) => createHash("sha256").update(value).digest("hex");

async function authorizedBatch(t, packages) {
  const workspace = await mkdtemp(join(tmpdir(), "ensinamath-authorized-"));
  t.after(() => rm(workspace, { recursive: true }));
  const batchId = "fixture-authorized";
  const folder = join(workspace, ".ingestion", batchId);
  await mkdir(join(folder, "items"), { recursive: true });
  const items = Object.entries(packages).map(([id, item]) => ({ id, bytes: JSON.stringify(item) }));
  const manifest = JSON.stringify({ version: 1, batch: batchId,
    items: items.map(({ id, bytes }) => ({ id, packageSha256: sha(bytes) })) });
  const target = { host: "127.0.0.1", port: 54322, database: "postgres", cluster: "123", role: "ensinamath_ingest" };
  const authorization = JSON.stringify({ version: 1, batchId, manifestSha256: sha(manifest), count: items.length, target });
  const args = { workspace, batchId, authorizationSha256: sha(authorization),
    connect: async () => assert.fail("invalid inputs must fail before opening PostgreSQL") };
  const authPath = join(folder, "autorizacao-persistente.json");
  const manifestPath = join(folder, "manifesto-pacotes.json");
  for (const { id, bytes } of items) await writeFile(join(folder, "items", id + ".json"), bytes);
  await writeFile(manifestPath, manifest);
  return { args, authorization, authPath, manifest, manifestPath, folder };
}

test("requires a pinned authorization and exact manifest and package bytes before connecting", async (t) => {
  const reviewed = reviewedFixture();
  const item = JSON.stringify(reviewed);
  const { args, authorization, authPath, manifest, manifestPath, folder } = await authorizedBatch(t, { one: reviewed });
  const itemPath = join(folder, "items", "one.json");
  await assert.rejects(runAuthorizedIngestion(args), { message: "invalid_authorization" });
  await writeFile(authPath, authorization);
  await writeFile(manifestPath, manifest + "\n");
  await assert.rejects(runAuthorizedIngestion(args), { message: "invalid_manifest" });
  await writeFile(manifestPath, manifest);
  await writeFile(itemPath, item + "\n");
  await assert.rejects(runAuthorizedIngestion(args), { message: "invalid_manifest" });
  await writeFile(itemPath, item);
  await assert.rejects(runAuthorizedIngestion({ ...args, authorizationSha256: "a".repeat(64) }),
    { message: "invalid_authorization" });
  await assert.rejects(runAuthorizedIngestion({ ...args, connect: async () => {
    await writeFile(itemPath, item + "\n");
    return { importDraft: async () => assert.fail("changed item reached PostgreSQL"), close: async () => {} };
  } }), { message: "invalid_manifest" });
});

for (const [scenario, second] of [
  ["identical packages", reviewedFixture()],
  ["different content", { ...reviewedFixture(), solution: [{ kind: "text", text: "Outra resolução de teste." }] }],
]) {
  test(`rejects repeated ingestion keys for ${scenario} with distinct file IDs before connecting or writing`, async (t) => {
    const { args, authorization, authPath } = await authorizedBatch(t, { one: reviewedFixture(), two: second });
    await writeFile(authPath, authorization);
    const importDraft = t.mock.fn(async () => assert.fail("duplicate package reached the importer"));
    const connect = t.mock.fn(async () => ({ importDraft, close: async () => {} }));
    await assert.rejects(runAuthorizedIngestion({ ...args, connect }), { message: "invalid_manifest" });
    assert.equal(connect.mock.callCount(), 0);
    assert.equal(importDraft.mock.callCount(), 0);
  });
}

test("accepts distinct ingestion keys and reuses their identities on a separate authorized run", async (t) => {
  const packages = { one: reviewedFixture("one"), two: reviewedFixture("two") };
  const { args, authorization, authPath } = await authorizedBatch(t, packages);
  await writeFile(authPath, authorization);
  const versions = new Map();
  const importDraft = t.mock.fn(async (_payload, _batchId, key) => {
    const existing = versions.get(key);
    if (existing) return { ...existing, result: "reused" };
    const versionId = `00000000-0000-0000-0000-00000000000${versions.size + 1}`;
    const created = { result: "inserted", questionId: key, versionId };
    versions.set(key, created);
    return created;
  });
  const connect = t.mock.fn(async () => ({ importDraft, close: async () => {} }));
  const first = await runAuthorizedIngestion({ ...args, connect });
  assert.deepEqual(first.map(({ result }) => result), ["inserted", "inserted"]);
  for (const [index, item] of Object.values(packages).entries()) {
    assert.deepEqual(importDraft.mock.calls[index].arguments, [toImportPayload(item), args.batchId, ingestKey(item.occurrence)]);
  }
  const replay = await runAuthorizedIngestion({ ...args, connect });
  assert.deepEqual(replay, first.map((receipt) => ({ ...receipt, result: "reused" })));
  assert.equal(versions.size, 2);
  assert.equal(importDraft.mock.callCount(), 4);
  assert.equal(connect.mock.callCount(), 2);
});
