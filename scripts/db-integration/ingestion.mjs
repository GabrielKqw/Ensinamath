import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { reviewedFixture } from "../../tests/fixtures/ingestion.mjs";
import { exerciseEditorialFlow } from "../../tests/fixtures/editorial-flow.mjs";
import { requireLocal } from "../check-local-db-network.mjs";
import { connectQuestionBankLogin } from "./privileges.mjs";

const block = (text) => [{ kind: "text", text }];
const evidence = { evidence: "ficha-sintetica", reviewer: "revisor-teste", reviewedAt: "2026-12-01T10:00:00.000Z" };
const digest = createHash("sha256").update("fixture-sintetica").digest("hex");
const fixture = (reference) => ({
  version: 1,
  documentId: "materiais-autorais-de-teste",
  edition: "edicao-1",
  reference,
  documentSha256: digest,
  pages: [1],
  difficulty: "easy",
  primarySubtopicId: "triangles",
  secondarySubtopicIds: ["quadrilaterals"],
  statement: block("Quantos lados tem um triângulo?"),
  alternatives: [{ id: "a", content: block("Três") }, { id: "b", content: block("Quatro") }],
  correctAlternativeId: "a",
  solution: block("A definição de triângulo exige três lados."),
  source: { kind: "authorial", author: "Equipe de testes", ...evidence },
  mathReview: evidence,
  assets: [],
});

function withResources(item) {
  const id = randomUUID();
  return {
    ...item,
    support: { id: randomUUID(), content: block("Considere um polígono simples."), sourceLabel: "Apoio autoral", ...evidence },
    assets: [{ id, visibility: "presentation", objectKey: `assets/${id}.png`, mimeType: "image/png",
      width: 10, height: 10, sha256: digest, sourceLabel: "Figura autoral", ...evidence }],
    statement: [...item.statement, { kind: "image", assetId: id, alt: "Triângulo desenhado" }],
  };
}

const keyOf = ({ documentId, edition, reference }) => `ingest-v1:${createHash("sha256")
  .update([documentId, edition, reference].join("\n")).digest("hex")}`;
const scalar = async (client, sql, parameters) => (await client.query(sql, parameters)).rows[0].value;
const conflict = { code: "23514", message: "import_conflict" };
const invalid = { code: "23514", message: "import_invalid_package" };

async function importDraft(client, item, batch = "lote-sintetico") {
  const result = await client.query("SELECT * FROM question_editorial.import_draft($1::jsonb, $2::text)", [item, batch]);
  assert.equal(result.rowCount, 1);
  const row = result.rows[0];
  assert.deepEqual(Object.keys(row), ["result", "question_id", "version_id"]);
  assert.equal(row.question_id, keyOf(item));
  assert.match(row.version_id, /^[0-9a-f-]{36}$/);
  return row;
}

export async function testIngestion(admin, destination, editorDestination, route, workspace) {
  const sessions = [];
  const connect = async (config = destination) => {
    const client = await connectQuestionBankLogin(admin, config);
    sessions.push(client);
    await client.query("SET statement_timeout = '4s'; SET lock_timeout = '3s'");
    return client;
  };
  const status = (id) => scalar(admin, "SELECT status AS value FROM question_catalog.question_versions WHERE id = $1", [id]);
  const absent = (item) => scalar(admin, "SELECT NOT EXISTS(SELECT 1 FROM question_catalog.questions WHERE ingest_key = $1) AS value", [keyOf(item)]);
  let passed = 0;
  const check = async (name, exercise) => {
    try {
      await exercise();
    } catch (error) {
      const detail = error instanceof assert.AssertionError ? ` ${error.message.slice(0, 700)}`
        : /^[a-z_]+$/.test(error.message) ? ` ${error.message}` : "";
      requireLocal(false, `Ingestão ${route}: ${name} (${error.code ?? "sem SQLSTATE"}).${detail}`);
    }
    passed++;
    console.log(`  ok - ${name}`);
  };

  try {
    const first = await connect();
    const second = await connect();
    const editor = await connect(editorDestination);
    const item = withResources(fixture("reexecucao"));
    let initial;
    await check("grava rascunho com todos os vínculos e reaproveita os mesmos IDs", async () => {
      initial = await importDraft(first, item);
      assert.equal(initial.result, "inserted");
      assert.equal(await status(initial.version_id), "draft");
      const result = await admin.query(`
        SELECT q.ingest_key, v.supporting_text_id, s.import_batch_ref, encode(s.document_sha256, 'hex') AS document_sha256,
          (SELECT count(*)::int FROM question_catalog.question_alternatives WHERE version_id = v.id) AS alternatives,
          (SELECT correct_alternative_id FROM question_grading.question_answers WHERE version_id = v.id) AS answer,
          (SELECT subtopic_id FROM question_editorial.question_version_secondary_topics WHERE version_id = v.id) AS secondary,
          (SELECT object_key FROM question_editorial.content_assets WHERE id = $2::uuid) AS object_key
        FROM question_catalog.questions q JOIN question_catalog.question_versions v ON q.id = v.question_id
        JOIN question_editorial.question_sources s ON v.id = s.version_id WHERE v.id = $1`, [initial.version_id, item.assets[0].id]);
      assert.deepEqual(result.rows, [{ ingest_key: initial.question_id, supporting_text_id: item.support.id,
        import_batch_ref: "lote-sintetico", document_sha256: digest, alternatives: 2,
        answer: "a", secondary: "quadrilaterals", object_key: item.assets[0].objectKey }]);
      assert.deepEqual(await importDraft(second, item, "outro-lote"), { ...initial, result: "reused" });
      assert.equal(await scalar(admin, "SELECT import_batch_ref AS value FROM question_editorial.question_sources WHERE version_id = $1",
        [initial.version_id]), "lote-sintetico");
    });

    await check("rejeita alterações de conteúdo, gabarito, procedência e recursos com a mesma chave", async () => {
      for (const changed of [
        { ...item, statement: [...block("Enunciado diferente"), item.statement[1]] },
        { ...item, correctAlternativeId: "b" },
        { ...item, alternatives: [...item.alternatives].reverse() },
        { ...item, source: { ...item.source, author: "Outro autor" } },
        { ...item, mathReview: { ...item.mathReview, evidence: "outra-ficha" } },
        { ...item, assets: [{ ...item.assets[0], width: 11 }] },
        { ...item, support: { ...item.support, content: block("Apoio diferente") } },
      ]) await assert.rejects(importDraft(first, changed), conflict);
      assert.deepEqual(await importDraft(second, item), { ...initial, result: "reused" });
      assert.equal(await scalar(admin, "SELECT count(*)::int AS value FROM question_catalog.question_versions WHERE question_id = $1",
        [initial.question_id]), 1);
    });

    await check("aprovação e retirada seguem com o editor e a importação preserva a versão congelada", async () => {
      await assert.rejects(first.query("SELECT question_editorial.approve_version($1)", [initial.version_id]), { code: "42501" });
      await editor.query("SELECT question_editorial.approve_version($1)", [initial.version_id]);
      assert.equal(await status(initial.version_id), "approved");
      await assert.rejects(importDraft(first, { ...item, difficulty: "hard" }), conflict);
      assert.deepEqual(await importDraft(second, item), { ...initial, result: "reused" });
      assert.equal(await status(initial.version_id), "approved");
      await editor.query("SELECT question_editorial.revoke_source($1, 'A fonte sintética foi revogada')", [initial.version_id]);
      assert.deepEqual(await importDraft(first, item), { ...initial, result: "reused" });
      assert.equal(await status(initial.version_id), "withdrawn");
      assert.equal(await scalar(admin, "SELECT permission_status AS value FROM question_editorial.question_sources WHERE version_id = $1",
        [initial.version_id]), "denied");
    });

    await check("banco rejeita pacotes inválidos mesmo quando enviados diretamente", async () => {
      const malformed = fixture("invalida");
      for (const [payload, expected] of [
        [{ ...malformed, version: 2 }, invalid],
        [{ ...malformed, unexpected: true }, invalid],
        [{ ...malformed, mathReview: {} }, invalid],
        [{ ...malformed, mathReview: { evidence: "ficha", methods: [] } }, invalid],
        [{ ...malformed, mathReview: { evidence: "ficha", methods: ["computational", "computational"] } }, invalid],
        [{ ...malformed, mathReview: { evidence: "ficha", methods: ["unknown"] } }, invalid],
        [{ ...malformed, mathReview: { evidence: "ficha", methods: ["human"] } }, invalid],
        [{ ...malformed, mathReview: { ...evidence, methods: ["ai_assisted"] } }, invalid],
        [{ ...malformed, mathReview: { evidence: " ", methods: ["ai_assisted"] } }, invalid],
        [{ ...malformed, source: { kind: "authorial" } }, invalid],
        [{ ...malformed, source: { kind: "authorial", ...evidence } }, invalid],
        [{ ...malformed, alternatives: [malformed.alternatives[0]] }, invalid],
        [{ ...malformed, alternatives: [{ id: "á".repeat(129), content: block("Opção") }, malformed.alternatives[1]] }, invalid],
        [{ ...malformed, alternatives: [{ id: "\u00a0\ufeff", content: block("Opção") }, malformed.alternatives[1]] }, invalid],
        [{ ...malformed, statement: [{ kind: "table", headers: ["A", "B"], rows: [["1"]] }] }, { code: "23514" }],
        [{ ...malformed, primarySubtopicId: "termo_inexistente" }, { code: "23514" }],
        [{ ...malformed, primarySubtopicId: "areas_and_perimeters" }, { code: "23514", message: "taxonomy_term_inactive" }],
      ]) {
        await assert.rejects(importDraft(first, payload), expected);
        assert.ok(await absent(malformed));
      }
      await first.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
      try {
        await assert.rejects(importDraft(first, malformed), { code: "0A000" });
      } finally {
        await first.query("ROLLBACK");
      }
      assert.ok(await absent(malformed));
    });

    await check("métodos sem revisão humana são rastreáveis e a decisão de aprovação continua restrita", async () => {
      const automated = { evidence: "ficha-tecnica", methods: ["ai_assisted", "computational"] };
      const reviewed = { ...fixture("revisao-sem-humano"), mathReview: automated };
      const initial = await importDraft(first, reviewed);
      assert.deepEqual((await admin.query(`
        SELECT status, math_review_methods, math_review_evidence, math_reviewer_ref, math_reviewed_at
        FROM question_catalog.question_versions WHERE id = $1`, [initial.version_id])).rows, [{
        status: "draft", math_review_methods: automated.methods, math_review_evidence: automated.evidence,
        math_reviewer_ref: null, math_reviewed_at: null,
      }]);
      await assert.rejects(importDraft(first, { ...reviewed, mathReview: { ...automated, methods: ["ai_assisted"] } }), conflict);
      await assert.rejects(first.query("SELECT question_editorial.approve_version($1)", [initial.version_id]), { code: "42501" });
      await editor.query("SELECT question_editorial.approve_version($1)", [initial.version_id]);
      assert.equal(await status(initial.version_id), "approved");
      assert.deepEqual(await importDraft(second, reviewed), { ...initial, result: "reused" });
      await assert.rejects(admin.query(`
        UPDATE question_catalog.question_versions SET math_review_methods = ARRAY['computational']
        WHERE id = $1`, [initial.version_id]), { message: "version_frozen" });

      const legacy = await importDraft(first, fixture("sem-evidencia"));
      await admin.query(`
        UPDATE question_catalog.question_versions SET math_review_evidence = NULL,
          math_reviewer_ref = NULL, math_reviewed_at = NULL WHERE id = $1`, [legacy.version_id]);
      await assert.rejects(editor.query("SELECT question_editorial.approve_version($1)", [legacy.version_id]),
        { code: "23514", constraint: "question_versions_math_review_check" });
      assert.equal(await status(legacy.version_id), "draft");
    });

    await check("rollback integral de questão, versão, fonte, alternativas, gabarito, apoio e figuras", async () => {
      const rollbackItem = withResources(fixture("rollback"));
      const { support, assets } = rollbackItem;
      await assert.rejects(importDraft(first, {
        ...rollbackItem, solution: [{ kind: "table", headers: ["A", "B"], rows: [["1"]] }],
      }), { code: "23514" });
      assert.ok(await absent(rollbackItem));
      assert.equal(await scalar(admin, `SELECT NOT EXISTS (SELECT 1 FROM question_editorial.supporting_texts WHERE id = $1)
        AND NOT EXISTS (SELECT 1 FROM question_editorial.content_assets WHERE id = $2) AS value`, [support.id, assets[0].id]), true);
      await first.query("BEGIN");
      const created = await importDraft(first, rollbackItem);
      await assert.rejects(first.query("SELECT 1 / 0"), { code: "22012" });
      await first.query("ROLLBACK");
      assert.ok(await absent(rollbackItem));
      assert.equal(await scalar(admin, `SELECT sum(count)::int AS value FROM (
        SELECT count(*) FROM question_catalog.question_versions WHERE id = $1
        UNION ALL SELECT count(*) FROM question_catalog.question_alternatives WHERE version_id = $1
        UNION ALL SELECT count(*) FROM question_grading.question_answers WHERE version_id = $1
        UNION ALL SELECT count(*) FROM question_editorial.question_sources WHERE version_id = $1
        UNION ALL SELECT count(*) FROM question_editorial.question_version_secondary_topics WHERE version_id = $1
        UNION ALL SELECT count(*) FROM question_editorial.supporting_texts WHERE id = $2
        UNION ALL SELECT count(*) FROM question_editorial.content_assets WHERE id = $3
      ) AS changes`, [created.version_id, rollbackItem.support.id, rollbackItem.assets[0].id]), 0);
    });

    await check("importações concorrentes esperam a trava e convergem para a mesma versão", async () => {
      const raceItem = fixture("concorrente");
      const firstPid = await scalar(first, "SELECT pg_backend_pid() AS value");
      const secondPid = await scalar(second, "SELECT pg_backend_pid() AS value");
      await first.query("BEGIN");
      let pending;
      try {
        const winner = await importDraft(first, raceItem);
        pending = importDraft(second, raceItem).then((value) => ({ value }), (error) => ({ error }));
        let waiting = false;
        const deadline = performance.now() + 2000;
        while (!waiting && performance.now() < deadline) {
          waiting = await scalar(admin, "SELECT $1::int = ANY(pg_blocking_pids($2::int)) AS value", [firstPid, secondPid]);
          if (!waiting) await wait(20);
        }
        assert.ok(waiting, "a segunda importação deve aguardar a primeira transação");
        assert.equal((await first.query("COMMIT")).command, "COMMIT");
        assert.deepEqual(await pending, { value: { ...winner, result: "reused" } });
      } finally {
        await first.query("ROLLBACK");
        await pending;
      }
    });

    await check("reconcilia IDs após o servidor confirmar o COMMIT sem resposta final ao cliente", async () => {
      const uncertain = await connect();
      const lostItem = fixture("confirmacao-perdida");
      await uncertain.query("BEGIN");
      const created = await importDraft(uncertain, lostItem);
      // Keep the client awaiting ReadyForQuery until the independent observer sees the commit.
      const response = uncertain.query("COMMIT; SELECT pg_sleep(10)").then(() => "received", () => "lost");
      try {
        const deadline = performance.now() + 2000;
        while (await absent(lostItem) && performance.now() < deadline) await wait(20);
        assert.equal(await status(created.version_id), "draft");
      } finally {
        await uncertain.end();
        sessions.splice(sessions.indexOf(uncertain), 1);
      }
      assert.equal(await response, "lost");
      assert.deepEqual(await importDraft(second, lostItem), { ...created, result: "reused" });
    });

    await check("CLI confirma o cluster, verifica as figuras e retoma o lote com os mesmos IDs", async () => {
      const [{ openLocalImporter }, { runBatch }] = await Promise.all([
        import("../ingestion/database.mts"), import("../ingestion/batch.mts"),
      ]);
      const batchId = route === "atualização" ? "fixture-upgrade" : "fixture-clean";
      const batchPath = join(workspace, ".ingestion", batchId);
      const itemsPath = join(batchPath, "items");
      const packagePath = join(itemsPath, "sintetica.json");
      await mkdir(itemsPath, { recursive: true });
      const item = reviewedFixture("via-cli");
      const image = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jS+sAAAAASUVORK5CYII=", "base64");
      const assetId = randomUUID();
      const objectKey = `assets/${assetId}.png`;
      const asset = { ...item.mathReview, id: assetId, visibility: "presentation", objectKey,
        mimeType: "image/png", width: 1, height: 1, sourceLabel: "Figura de teste", publicationAllowed: true,
        sha256: createHash("sha256").update(image).digest("hex") };
      item.assets.push(asset);
      item.statement.push({ kind: "image", assetId, alt: "Ponto para teste de ingestão" });
      await mkdir(join(workspace, ".ingestion", "assets"), { recursive: true });
      const assetPath = join(workspace, ".ingestion", objectKey);
      await writeFile(assetPath, image, { flag: "wx" });
      await writeFile(packagePath, JSON.stringify(item), { flag: "wx" });
      const batch = { workspace, batchId };
      assert.deepEqual((await runBatch(batch)).map(({ result }) => result), ["validated"]);
      assert.equal(await absent(item.occurrence), true);
      const cluster = await scalar(admin, "SELECT system_identifier::text AS value FROM pg_catalog.pg_control_system()");
      const config = { database: destination.database, cluster, password: destination.password };
      await assert.rejects(async () => {
        const bad = await openLocalImporter({ ...config, cluster: String(BigInt(cluster) + 1n) });
        await bad.close();
      });
      const importer = await openLocalImporter(config);
      try {
        const options = { ...batch, importDraft: importer.importDraft };
        const [created] = await runBatch(options);
        assert.equal(created.result, "inserted");
        assert.equal(created.questionId, keyOf(item.occurrence));
        assert.equal(await status(created.versionId), "draft");
        const [reused] = await runBatch(options);
        assert.equal(reused.result, "reused");
        assert.equal(reused.versionId, created.versionId);
        const receipt = await readFile(join(batchPath, "receipts", "sintetica.json"), "utf8");
        assert.deepEqual(JSON.parse(receipt), reused);
        assert.ok(!receipt.includes(destination.password));
        await writeFile(assetPath, Buffer.concat([image, Buffer.from("mudança")]));
        const [tampered] = await runBatch(options);
        assert.equal(tampered.result, "failed");
        assert.equal(tampered.error, "invalid_asset");
        assert.equal(await status(created.versionId), "draft");
      } finally {
        await importer.close();
      }
    });

    if (route === "instalação limpa") {
      await check("rota autorizada reprova divergências e recupera rollback, perda de resposta e conflito", async () => {
        const { openAuthorizedImporter } = await import("../ingestion/database.mts");
        const { runAuthorizedIngestion } = await import("../ingestion/persistent.mts");
        const cluster = await scalar(admin, "SELECT system_identifier::text AS value FROM pg_catalog.pg_control_system()");
        const target = { host: "127.0.0.1", port: 54323, database: destination.database, cluster, role: "ensinamath_ingest" };
        const connect = (target) => openAuthorizedImporter(target, destination.password);
        for (const change of [{ host: "127.0.0.2" }, { port: 54322 }, { database: "postgres" },
          { database: target.database + "_rehearsal" }, { cluster: String(BigInt(cluster) + 1n) }, { role: "ensinamath_editor" }]) {
          await assert.rejects(connect({ ...target, ...change }), { code: "invalid_destination" });
        }
        await admin.query("GRANT UPDATE (status) ON question_catalog.question_versions TO ensinamath_ingest");
        try {
          await assert.rejects(connect(target), { code: "invalid_destination" });
        } finally {
          await admin.query("REVOKE UPDATE (status) ON question_catalog.question_versions FROM ensinamath_ingest");
        }
        const batchId = "fixture-autorizada";
        const folder = join(workspace, ".ingestion", batchId);
        const items = join(folder, "items");
        await mkdir(items, { recursive: true });
        const item = reviewedFixture("rota-autorizada");
        const hash = (value) => createHash("sha256").update(value).digest("hex");
        const authorize = async (packageItem) => {
          const body = JSON.stringify(packageItem);
          const manifest = JSON.stringify({ version: 1, batch: batchId, items: [{ id: "one", packageSha256: hash(body) }] });
          const authorization = JSON.stringify({ version: 1, batchId, manifestSha256: hash(manifest), count: 1, target });
          await writeFile(join(items, "one.json"), body);
          await writeFile(join(folder, "manifesto-pacotes.json"), manifest);
          await writeFile(join(folder, "autorizacao-persistente.json"), authorization);
          return { workspace, batchId, authorizationSha256: hash(authorization), connect };
        };
        const args = await authorize(item);
        const run = async (wrap) => {
          const [receipt] = await runAuthorizedIngestion({ ...args, connect: async (target) => {
            const session = await connect(target);
            return { ...session, importDraft: wrap(session.importDraft) };
          } });
          return receipt;
        };
        const rolledBack = await run((apply) => (payload, ...rest) =>
          apply({ ...payload, solution: [{ kind: "table", headers: ["A", "B"], rows: [["1"]] }] }, ...rest));
        assert.equal(rolledBack.error, "database_error");
        assert(await absent(item.occurrence));
        let committed;
        const interrupted = await run((apply) => async (...params) => {
          committed = await apply(...params);
          throw new Error("resposta perdida depois do COMMIT");
        });
        assert.equal(interrupted.error, "database_error");
        assert.equal(committed.result, "inserted");
        const [reused] = await runAuthorizedIngestion(args);
        assert.equal(reused.result, "reused");
        assert.equal(reused.versionId, committed.versionId);
        assert.equal(await status(reused.versionId), "draft");
        const changed = await authorize({ ...item, solution: block("Outra resolução") });
        const [collision] = await runAuthorizedIngestion(changed);
        assert.equal(collision.error, "import_conflict");
        assert.deepEqual(JSON.parse(await readFile(join(folder, "receipts-persistentes", "one.json"), "utf8")), collision);
      });

      await check("PDF sintético passa pela revisão e chega ao banco exclusivamente como rascunho", async () => {
        const { openLocalImporter } = await import("../ingestion/database.mts");
        const { runBatch } = await import("../ingestion/batch.mts");
        const { toImportPayload } = await import("../ingestion/contracts.mts");
        const cluster = await scalar(admin, "SELECT system_identifier::text AS value FROM pg_catalog.pg_control_system()");
        await exerciseEditorialFlow(async ({ workspace, batchId, reviewed, imagePath }) => {
          const importer = await openLocalImporter({ database: destination.database, cluster, password: destination.password });
          try {
            const options = { workspace, batchId, importDraft: importer.importDraft };
            const assetBytes = await readFile(imagePath);
            await writeFile(imagePath, Buffer.concat([assetBytes, Buffer.from("alterado")]));
            const refused = await runBatch(options);
            assert.equal(refused.find(({ itemId }) => itemId === "one").error, "invalid_asset");
            assert.equal(await absent(reviewed.occurrence), true);
            await writeFile(imagePath, assetBytes);

            const applied = await runBatch(options);
            const created = applied.find(({ itemId }) => itemId === "one");
            assert.equal(created.result, "inserted");
            assert.equal(created.questionId, keyOf(reviewed.occurrence));
            assert.equal(applied.find(({ itemId }) => itemId === "meta").result, "metadata_only");
            assert.equal(await absent({ documentId: "restrito", edition: "2026", reference: "meta" }), true);
            assert.equal(applied.find(({ itemId }) => itemId === "peer").result, "failed");
            assert.equal(await absent({ ...reviewed.occurrence, reference: "peer" }), true);
            const payload = toImportPayload(reviewed);
            const persisted = (await admin.query(`
              SELECT v.status, v.statement, v.math_review_evidence, a.correct_alternative_id, a.solution,
                     pg_catalog.encode(s.document_sha256, 'hex') AS document_sha256, s.import_batch_ref
              FROM question_catalog.question_versions v
              JOIN question_grading.question_answers a ON a.version_id = v.id
              JOIN question_editorial.question_sources s ON s.version_id = v.id
              WHERE v.id = $1
            `, [created.versionId])).rows[0];
            assert.deepEqual(persisted, {
              status: "draft", statement: reviewed.statement, math_review_evidence: payload.mathReview.evidence,
              correct_alternative_id: reviewed.correctAlternativeId, solution: reviewed.solution,
              document_sha256: reviewed.occurrence.documentSha256, import_batch_ref: batchId,
            });
            const reused = (await runBatch(options)).find(({ itemId }) => itemId === "one");
            assert.deepEqual(reused, { ...created, result: "reused" });
            assert.equal(await status(created.versionId), "draft");
          } finally {
            await importer.close();
          }
        });
      });
    }
  } finally {
    await Promise.all(sessions.map((client) => client.end()));
  }
  console.log(`Ingestão ${route}: ${passed} cenários exercitados.`);
}
