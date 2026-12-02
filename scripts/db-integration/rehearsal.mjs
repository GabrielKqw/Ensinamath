import assert from "node:assert/strict";
import { join } from "node:path";
import {
  checkDirectory, maxPackageBytes, readPackage, readPrivateFile, runBatch, writePrivateFile,
} from "../ingestion/batch.mts";
import { ingestKey, parseReviewedItem, toImportPayload } from "../ingestion/contracts.mts";
import { openLocalImporter } from "../ingestion/database.mts";

export async function rehearseIngestion({ workspace, batchId, admin, cluster, checkInterrupted, destination }) {
  const batch = await checkDirectory(join(workspace, ".ingestion", batchId));
  const items = await checkDirectory(join(batch, "items"));
  const dryRun = await runBatch({ workspace, batchId });
  assert(dryRun.length > 0 && dryRun.every(({ result }) => result === "validated"));
  const expected = new Map();
  for (const receipt of dryRun) {
    const item = parseReviewedItem(readPackage(await readPrivateFile(join(items, receipt.itemId + ".json"), maxPackageBytes)));
    assert.equal(ingestKey(item.occurrence), receipt.ingestKey);
    assert(!expected.has(receipt.ingestKey));
    expected.set(receipt.ingestKey, toImportPayload(item));
  }
  const keys = [...expected.keys()];
  const failureKey = keys.find(key => expected.get(key).assets.length > 0) ?? keys[0];
  const failureAssets = expected.get(failureKey).assets.map(({ id }) => id).filter(id =>
    keys.every(key => key === failureKey || expected.get(key).assets.every(asset => asset.id !== id)));
  const persisted = async () => (await admin.query(`
    SELECT q.id, q.ingest_key, question_editorial.canonical_id(q.id) AS root, v.id AS version_id,
      v.version_no, v.status, v.difficulty, v.math_review_methods, v.math_reviewer_ref,
      v.math_reviewed_at, v.math_review_evidence, s.import_batch_ref, s.permission_status,
      (v.subject = subject.label AND v.subtopic = topic.label AND
        topic.deactivated_at IS NULL AND subject.deactivated_at IS NULL) AS active_taxonomy,
      (SELECT count(*)::int FROM challenge_admin.daily_challenge_items i WHERE i.version_id = v.id) AS scheduled
    FROM question_catalog.questions q
    LEFT JOIN question_catalog.question_versions v ON v.question_id = q.id
    LEFT JOIN question_editorial.question_sources s ON s.version_id = v.id
    LEFT JOIN question_catalog.subtopics topic ON topic.id = v.primary_subtopic_id
    LEFT JOIN question_catalog.subjects subject ON subject.id = topic.subject_id
    WHERE q.ingest_key = ANY($1::text[]) OR q.id = ANY($1::text[]) OR s.import_batch_ref = $2
    ORDER BY q.id, v.version_no`, [keys, batchId])).rows;
  assert.deepEqual(await persisted(), []);
  const countFailureAssets = async () => (await admin.query(`
    SELECT count(*)::int AS count FROM question_editorial.content_assets WHERE id = ANY($1::uuid[])
  `, [failureAssets])).rows[0].count;
  assert.equal(await countFailureAssets(), 0);

  const importer = await openLocalImporter({ database: destination.database, password: destination.password, cluster });
  let first, recovered, replayed, snapshot;
  try {
    const run = (importDraft) => runBatch({ workspace, batchId, importDraft });
    first = await run((payload, batch, key) => {
      checkInterrupted();
      // The table passes the entry shape and fails content validation after the transactional writes.
      const invalidSolution = [{ kind: "table", headers: ["A", "B"], rows: [["1"]] }];
      return importer.importDraft(key === failureKey ? { ...payload, solution: invalidSolution } : payload, batch, key);
    });
    assert.equal(first.length, keys.length);
    assert(first.every(receipt => receipt.ingestKey === failureKey
      ? receipt.result === "failed" && receipt.error === "database_error" : receipt.result === "inserted"));
    const afterFailure = await persisted();
    assert.equal(afterFailure.length, keys.length - 1);
    assert(!afterFailure.some(row => row.ingest_key === failureKey));
    assert.equal(await countFailureAssets(), 0);

    const importDraft = (...args) => {
      checkInterrupted();
      return importer.importDraft(...args);
    };
    recovered = await run(importDraft);
    snapshot = await persisted();
    replayed = await run(importDraft);
    assert.deepEqual(await persisted(), snapshot);
  } finally {
    await importer.close();
  }

  assert.equal(snapshot.length, keys.length);
  assert.equal(recovered.length, keys.length);
  assert.equal(replayed.length, keys.length);
  const firstReceipts = new Map(first.map(receipt => [receipt.ingestKey, receipt]));
  const recoveredReceipts = new Map(recovered.map(receipt => [receipt.ingestKey, receipt]));
  for (const receipt of replayed) {
    const earlier = recoveredReceipts.get(receipt.ingestKey);
    assert.equal(earlier.result, receipt.ingestKey === failureKey ? "inserted" : "reused");
    if (receipt.ingestKey !== failureKey) {
      assert.deepEqual(earlier, { ...firstReceipts.get(receipt.ingestKey), result: "reused" });
    }
    assert.deepEqual(receipt, { ...earlier, result: "reused" });
    assert.deepEqual(readPackage(await readPrivateFile(join(batch, "receipts", receipt.itemId + ".json"), maxPackageBytes)), receipt);
  }
  for (const row of snapshot) {
    const payload = expected.get(row.ingest_key);
    const receipt = recoveredReceipts.get(row.ingest_key);
    assert.equal(row.id, receipt.questionId);
    assert.equal(row.root, row.id);
    assert.equal(row.version_id, receipt.versionId);
    assert.equal(row.version_no, 1);
    assert.equal(row.status, "draft");
    assert.equal(row.difficulty, payload.difficulty);
    assert.equal(row.scheduled, 0);
    assert.equal(row.active_taxonomy, true);
    assert.equal(row.import_batch_ref, batchId);
    assert.equal(row.permission_status, "permitted");
    assert.deepEqual(row.math_review_methods, payload.mathReview.methods ?? null);
    assert.equal(row.math_reviewer_ref, payload.mathReview.reviewer ?? null);
    assert.equal(row.math_reviewed_at?.toISOString() ?? null,
      payload.mathReview.reviewedAt ? new Date(payload.mathReview.reviewedAt).toISOString() : null);
    assert.equal(row.math_review_evidence, payload.mathReview.evidence);
  }
  assert.equal(new Set(snapshot.map(({ root }) => root)).size, keys.length);
  assert.equal(new Set(snapshot.map(({ version_id }) => version_id)).size, keys.length);
  assert.equal(await countFailureAssets(), failureAssets.length);

  // Each reused receipt follows the SQL comparison of the exact persisted content, source and dependencies.
  const distribution = Object.fromEntries(Object.entries(Object.groupBy(snapshot, row => row.difficulty))
    .map(([difficulty, rows]) => [difficulty, rows.length]));
  const summary = { result: "verified", drafts: snapshot.length, distribution, reused: replayed.length,
    rolledBack: firstReceipts.get(failureKey).itemId, scheduled: 0 };
  const evidence = { version: 1, batchId, database: destination.database, summary, dryRun, first, recovered, replayed, snapshot };
  await writePrivateFile(batch, "ensaio-" + destination.database + ".json", JSON.stringify(evidence, null, 2) + "\n", true);
  console.log("Ensaio privado verificado. " + JSON.stringify(summary));
}
