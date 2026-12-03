import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { requireLocal } from "../check-local-db-network.mjs";

const versions = "question_catalog.question_versions";
const alternatives = "question_catalog.question_alternatives";
const secondaryTopics = "question_editorial.question_version_secondary_topics";
const challenges = "challenge_admin.daily_challenges";
const items = "challenge_admin.daily_challenge_items";
const id = (value) => `md5('${value}')::uuid`;
const version = (n) => id(`version-${n}`);
const day = (offset) => id(`day-${offset}`);
const approve = (n) => `SELECT question_editorial.approve_version(${version(n)})`;
const publish = (offset) => `SELECT challenge_admin.publish_challenge(${day(offset)})`;
const schedule = (offset, ...numbers) => `
  INSERT INTO ${items} (id, challenge_id, version_id, question_id, difficulty)
  SELECT md5('${offset}:' || question_id)::uuid, ${day(offset)}, id, question_id, difficulty
  FROM ${versions} WHERE id IN (${numbers.map(version).join(", ")})`;
const scalar = async (client, sql, values) => (await client.query(sql, values)).rows[0].value;
const versionStatus = (n) => `SELECT status AS value FROM ${versions} WHERE id = ${version(n)}`;
const challengeStatus = (offset) => `SELECT status AS value FROM ${challenges} WHERE id = ${day(offset)}`;

export async function testEditorialConcurrency({ admin, connect, connectEditor, checkInterrupted }) {
  let first;
  let second;
  let editorFirst;
  let editorSecond;
  const pids = new Map();
  let passed = 0;

  const check = async (name, exercise) => {
    checkInterrupted();
    try {
      await exercise();
    } catch (error) {
      requireLocal(false, `Teste editorial falhou: ${name} (${error.code ?? "sem SQLSTATE"}: ${error.message}).`);
    }
    passed++;
    console.log(`  ok - ${name}`);
  };

  try {
    first = await connect();
    second = await connect();
    editorFirst = await connectEditor();
    editorSecond = await connectEditor();
    for (const client of [first, second, editorFirst, editorSecond]) {
      await client.query("SET default_transaction_read_only = off; SET statement_timeout = '4s'; SET lock_timeout = '3s'");
      pids.set(client, await scalar(client, "SELECT pg_backend_pid() AS value"));
    }
    assert.equal(new Set(pids.values()).size, 4);

    const race = async ({ before, competing, observe, result, rejection, rollback = false, editors = false,
      writer = editors ? editorFirst : first, contender = editors ? editorSecond : second }) => {
      await writer.query("BEGIN");
      await contender.query("BEGIN");
      let pending;
      try {
        await writer.query(before);
        if (observe) await observe(contender);
        pending = contender.query(competing).then((value) => ({ value, error: null }), (error) => ({ error }));
        const deadline = performance.now() + 2_000;
        let blocked = false;
        while (performance.now() < deadline) {
          checkInterrupted();
          blocked = await scalar(admin, `
            SELECT $1::int = ANY(pg_blocking_pids($2::int)) AND EXISTS (
              SELECT 1 FROM pg_locks WHERE pid = $2 AND locktype = 'advisory'
                AND classid = 194831772 AND objid = 43 AND objsubid = 2 AND NOT granted
            ) AS value`, [pids.get(writer), pids.get(contender)]);
          if (blocked) break;
          await wait(20);
        }
        assert.ok(blocked, "a segunda sessão deve esperar pela transação da primeira");
        if (rollback) await assert.rejects(writer.query("SELECT 1 / 0"), { code: "22012" });
        assert.equal((await writer.query(rollback ? "ROLLBACK" : "COMMIT")).command, rollback ? "ROLLBACK" : "COMMIT");
        const { error, value } = await pending;
        if (rejection) {
          if (typeof rejection === "string") {
            assert.equal(error?.code, "23514");
            assert.equal(error.message, rejection);
          } else {
            assert.equal(error?.code, rejection.code);
            assert.equal(error.constraint, rejection.constraint);
          }
          await contender.query("ROLLBACK");
        } else {
          assert.equal(error, null);
          result?.(value);
          assert.equal((await contender.query("COMMIT")).command, "COMMIT");
        }
      } finally {
        await writer.query("ROLLBACK");
        await pending;
        await contender.query("ROLLBACK");
      }
    };

    await admin.query(readFileSync(new URL("./editorial-fixtures.sql", import.meta.url), "utf8"));
    await admin.query(readFileSync(new URL("./taxonomy-fixtures.sql", import.meta.url), "utf8"));
    const addTopic = (n, topic, slot) =>
      `INSERT INTO ${secondaryTopics} (version_id, subtopic_id, position) VALUES (${version(n)}, '${topic}', ${slot})`;
    await check("a última posição concorrente conserva a secundária confirmada", async () => {
      await admin.query(`${addTopic(6, "test_angles", 1)}; ${addTopic(6, "test_lines", 2)}`);
      await race({
        before: addTopic(6, "test_solids", 3), competing: addTopic(6, "test_equations", 3),
        rejection: { code: "23505", constraint: "question_version_secondary_topics_version_id_position_key" },
      });
      assert.deepEqual(await scalar(admin, `SELECT array_agg(subtopic_id ORDER BY position) AS value
        FROM ${secondaryTopics} WHERE version_id = ${version(6)}`), ["test_angles", "test_lines", "test_solids"]);
    });
    await check("lotes sobre as mesmas versões preservam a ordem das transações", async () => {
      const batch = (topic) => `UPDATE ${versions} SET primary_subtopic_id = '${topic}'
        WHERE id IN (${version(3)}, ${version(4)})`;
      await race({ before: batch("test_lines"), competing: batch("test_angles"),
        result: ({ rowCount }) => assert.equal(rowCount, 2) });
      assert.equal(await scalar(admin, `SELECT count(*)::int AS value FROM ${versions}
        WHERE id IN (${version(3)}, ${version(4)}) AND primary_subtopic_id = 'test_angles'`), 2);
      await admin.query(batch("areas_and_perimeters"));
    });
    await check("aprovação relê a nova principal antes de conferir os rótulos", async () => {
      await race({ before: `UPDATE ${versions} SET primary_subtopic_id = 'test_area' WHERE id = ${version(8)}`,
        competing: approve(8), contender: editorSecond, rejection: "taxonomy_labels_mismatch" });
      assert.equal(await scalar(admin, versionStatus(8)), "draft");
      await admin.query(`UPDATE ${versions} SET primary_subtopic_id = 'areas_and_perimeters' WHERE id = ${version(8)}`);
    });
    await check("aprovação relê a desativação do pai e a renomeação do subassunto", async () => {
      const subject = "UPDATE question_catalog.subjects SET deactivated_at";
      const subtopic = "UPDATE question_catalog.subtopics SET label";
      await race({ before: `${subject} = now() WHERE id = 'plane_geometry'`, competing: approve(8),
        contender: editorSecond, rejection: "taxonomy_term_inactive" });
      await admin.query(`${subject} = NULL WHERE id = 'plane_geometry'`);
      await race({ before: `${subtopic} = 'Nome de teste' WHERE id = 'areas_and_perimeters'`, competing: approve(8),
        contender: editorSecond, rejection: "taxonomy_labels_mismatch" });
      assert.equal(await scalar(admin, versionStatus(8)), "draft");
      await admin.query(`${subtopic} = 'Áreas e perímetros' WHERE id = 'areas_and_perimeters'`);
    });
    await check("aprovação congela a inserção e a movimentação concorrentes de secundárias", async () => {
      await race({ before: approve(7), writer: editorFirst, competing: addTopic(7, "test_area", 1),
        rejection: "version_child_frozen" });
      await race({ before: approve(8), writer: editorFirst,
        competing: `UPDATE ${secondaryTopics} SET version_id = ${version(8)} WHERE version_id = ${version(6)}`,
        rejection: "version_child_frozen" });
      assert.equal(await scalar(admin, `SELECT count(*)::int AS value FROM ${secondaryTopics}
        WHERE version_id IN (${version(7)}, ${version(8)})`), 0);
      assert.equal(await scalar(admin, `SELECT count(*)::int AS value FROM ${secondaryTopics}
        WHERE version_id = ${version(6)}`), 3);
    });
    await check("a troca da principal relê a secundária confirmada após esperar pela trava", async () => {
      const secondary = `INSERT INTO question_editorial.question_version_secondary_topics VALUES (${version(9)}, 'test_angles', 1)`;
      const primary = `UPDATE ${versions} SET primary_subtopic_id = 'test_angles' WHERE id = ${version(9)}`;
      await race({ before: secondary, competing: primary, rejection: "taxonomy_repeats_primary" });
      await admin.query(`DELETE FROM question_editorial.question_version_secondary_topics WHERE version_id = ${version(9)}`);
      await race({ before: secondary, competing: primary, rollback: true });
      assert.equal(await scalar(admin, `SELECT primary_subtopic_id AS value FROM ${versions} WHERE id = ${version(9)}`), "test_angles");
      await admin.query(`UPDATE ${versions} SET primary_subtopic_id = 'areas_and_perimeters' WHERE id = ${version(9)}`);
    });
    await check("aprovação espera edição concorrente e relê alternativas", async () => {
      await race({
        before: `UPDATE ${alternatives} SET position = 3 WHERE version_id = ${version(9)} AND position = 2`,
        competing: approve(9), rejection: "approval_alternative_positions",
        observe: async (client) => assert.equal(await scalar(client,
          `SELECT max(position) AS value FROM ${alternatives} WHERE version_id = ${version(9)}`), 2),
      });
      assert.equal(await scalar(admin, versionStatus(9)), "draft");
      await admin.query(`UPDATE ${alternatives} SET position = 2 WHERE version_id = ${version(9)} AND position = 3`);
    });
    await check("edição concorrente espera aprovação e encontra versão congelada", async () => {
      await race({
        before: approve(9),
        competing: `UPDATE ${alternatives} SET position = 3 WHERE version_id = ${version(9)} AND position = 2`,
        rejection: "version_child_frozen",
        observe: async (client) => assert.equal(await scalar(client, versionStatus(9)), "draft"),
      });
      assert.equal(await scalar(admin, versionStatus(9)), "approved");
    });

    await admin.query(`
      SELECT question_editorial.approve_version(id) FROM ${versions} WHERE status = 'draft';
      ${schedule(10, 1, 2, 3)}; ${schedule(20, 4, 5, 6)}; ${schedule(30, 7, 8, 9)};
      INSERT INTO question_editorial.question_duplicate_candidates
        (question_low_id, question_high_id, reason, status)
      VALUES ('editorial-7', 'editorial-8', 'Equivalência', 'pending')
    `);

    await check("publicação espera retirada de versão e mantém desafio em rascunho", async () => {
      await race({
        editors: true,
        before: `SELECT question_editorial.withdraw_version(${version(2)}, 'Retirada')`,
        competing: publish(10), rejection: "schedule_requires_approved_version",
        observe: async (client) => assert.equal(await scalar(client, versionStatus(2)), "approved"),
      });
      assert.equal(await scalar(admin, challengeStatus(10)), "draft");
    });
    await check("publicação espera retirada de recurso referenciado por apoio compartilhado", async () => {
      await race({
        editors: true,
        before: `SELECT question_editorial.withdraw_asset(${id("asset-1")}, 'Retirada')`,
        competing: publish(20), rejection: "schedule_requires_approved_version",
        observe: async (client) => assert.equal(await scalar(client, versionStatus(4)), "approved"),
      });
      assert.equal(await scalar(admin, challengeStatus(20)), "draft");
      assert.equal(await scalar(admin, versionStatus(1)), "withdrawn");
      assert.equal(await scalar(admin, versionStatus(4)), "withdrawn");
    });
    await check("publicação espera consolidação e encontra itens canônicos repetidos", async () => {
      await race({
        editors: true,
        before: "SELECT question_editorial.consolidate_questions('editorial-7', 'editorial-8', 'editorial-7', 'Revisor')",
        competing: publish(30), rejection: "publication_duplicate_identity",
        observe: async (client) => assert.equal(await scalar(client,
          "SELECT coalesce(canonical_question_id, id) AS value FROM question_catalog.questions WHERE id = 'editorial-8'"), "editorial-8"),
      });
      assert.equal(await scalar(admin, challengeStatus(30)), "draft");
      assert.equal(await scalar(admin, "SELECT question_editorial.canonical_id('editorial-8') AS value"), "editorial-7");
      await admin.query(`DELETE FROM ${items} WHERE challenge_id = ${day(30)}`);
    });
    await check("agendamentos concorrentes rejeitam membro equivalente e nova reserva da raiz", async () => {
      await race({
        before: schedule(40, 7),
        competing: schedule(50, 8), rejection: "schedule_requires_canonical_root",
      });
      await admin.query(`DELETE FROM ${items} WHERE challenge_id = ${day(40)}`);
      await race({
        before: schedule(40, 7),
        competing: schedule(50, 7), rejection: "schedule_repeats_canonical_question",
      });
      assert.equal(await scalar(admin, `SELECT count(*)::int AS value FROM ${items} WHERE challenge_id = ${day(50)}`), 0);
      await admin.query(`DELETE FROM ${items} WHERE challenge_id IN (${day(10)}, ${day(20)}, ${day(40)})`);
    });
    await check("rollback após retirada em cascata restaura recurso, versões e publicação", async () => {
      await admin.query(`${schedule(60, 7, 5, 6)}; ${publish(60)}`);
      const withdraw = `SELECT question_editorial.withdraw_asset(${id("asset-2")}, 'Retirada')`;
      await race({
        before: `${withdraw}; DO $$
          BEGIN
            IF (SELECT status FROM ${challenges} WHERE id = ${day(60)}) <> 'withdrawn' THEN
              RAISE EXCEPTION 'retirada não alcançou o desafio';
            END IF;
          END $$`,
        competing: schedule(110, 9), rollback: true,
        observe: async (client) => assert.equal(await scalar(client, challengeStatus(60)), "published"),
      });
      assert.equal(await scalar(admin, challengeStatus(60)), "published");
      assert.equal(await scalar(admin, versionStatus(7)), "approved");
      assert.equal(await scalar(admin, versionStatus(9)), "approved");
      assert.equal(await scalar(admin, `SELECT withdrawn_at AS value FROM question_editorial.content_assets
        WHERE id = ${id("asset-2")}`), null);
    });
    await check("escritas editoriais rejeitam isolamentos incompatíveis", async () => {
      for (const isolation of ["READ UNCOMMITTED", "REPEATABLE READ", "SERIALIZABLE"]) {
        await second.query(`BEGIN ISOLATION LEVEL ${isolation}`);
        try {
          await assert.rejects(second.query(`UPDATE ${versions} SET subject = subject WHERE false`),
            { code: "0A000", message: "editorial_requires_read_committed" });
        } finally {
          await second.query("ROLLBACK");
        }
      }
    });

    await check("retirada interna relê todas as publicações após esperar pela trava", async () => {
      await admin.query(schedule(170, 7, 5, 6));
      await race({
        before: publish(170),
        competing: `SELECT challenge_admin.withdraw_version_challenges(
          ${version(7)}, clock_timestamp(), 'Retirada auditada')`,
        observe: async (client) => assert.equal(await scalar(client, challengeStatus(170)), "draft"),
      });
      assert.equal(await scalar(admin, challengeStatus(60)), "withdrawn");
      assert.equal(await scalar(admin, challengeStatus(170)), "withdrawn");
      assert.equal(await scalar(admin, `SELECT count(*)::int AS value FROM ${challenges}
        WHERE id IN (${day(60)}, ${day(170)}) AND published_at IS NOT NULL
          AND withdrawal_reason = 'Retirada auditada'`), 2);
    });

    await check("DML direto mantém o snapshot inicial e a trava prévia atualiza a seleção", async () => {
      const questions = "question_catalog.questions";
      await race({
        before: `INSERT INTO ${questions} (id) VALUES ('audit-stale-row')`,
        competing: `DELETE FROM ${questions} WHERE id = 'audit-stale-row'`,
        result: ({ rowCount }) => assert.equal(rowCount, 0),
      });
      assert.equal(await scalar(admin, `SELECT count(*)::int AS value FROM ${questions} WHERE id = 'audit-stale-row'`), 1);
      await race({
        before: `INSERT INTO ${questions} (id) VALUES ('audit-fresh-row')`,
        competing: `SELECT question_editorial.lock_writes(); DELETE FROM ${questions} WHERE id = 'audit-fresh-row'`,
        result: ([, deletion]) => assert.equal(deletion.rowCount, 1),
      });
    });

    await check("retirada editorial espera publicação e invalida o desafio recém-confirmado", async () => {
      // Publish outside the 100-day window of earlier fixtures, including day 60's elapsed withdrawal.
      await admin.query(`INSERT INTO ${challenges} (id, challenge_date, status)
        SELECT ${day(270)}, challenge_date + 100, 'draft' FROM ${challenges} WHERE id = ${day(170)};
        ${schedule(270, 7, 5, 6)}`);
      await race({
        editors: true,
        before: publish(270),
        competing: `SELECT question_editorial.withdraw_version(${version(5)}, 'Retirada concorrente')`,
        observe: async (client) => assert.equal(await scalar(client, challengeStatus(270)), "draft"),
      });
      assert.equal(await scalar(admin, challengeStatus(270)), "withdrawn");
      assert.equal(await scalar(admin, versionStatus(5)), "withdrawn");
    });

    await check("uma consolidação concorrente relê as raízes depois do primeiro merge", async () => {
      await admin.query(`INSERT INTO question_editorial.question_duplicate_candidates
        (question_low_id, question_high_id, reason, status)
        VALUES ('editorial-3', 'editorial-7', 'Triagem', 'pending'),
               ('editorial-3', 'editorial-9', 'Triagem', 'pending')`);
      await race({
        editors: true,
        before: "SELECT question_editorial.consolidate_questions('editorial-3', 'editorial-7', 'editorial-7', 'Revisor')",
        competing: "SELECT question_editorial.consolidate_questions('editorial-3', 'editorial-9', 'editorial-3', 'Revisor')",
        rejection: "consolidation_invalid_root",
        observe: async (client) => assert.equal(await scalar(client,
          "SELECT coalesce(canonical_question_id, id) AS value FROM question_catalog.questions WHERE id = 'editorial-3'"), "editorial-3"),
      });
      assert.equal(await scalar(admin, `SELECT status AS value FROM question_editorial.question_duplicate_candidates
        WHERE question_low_id = 'editorial-3' AND question_high_id = 'editorial-9'`), "pending");
      await admin.query("SELECT question_editorial.consolidate_questions('editorial-3', 'editorial-9', 'editorial-7', 'Revisor')");
      assert.equal(await scalar(admin, "SELECT question_editorial.canonical_id('editorial-9') AS value"), "editorial-7");
    });
    await check("retirada preserva todas as secundárias durante uma remoção concorrente", async () => {
      await race({ before: `SELECT question_editorial.withdraw_version(${version(6)}, 'Retirada editorial')`,
        writer: editorFirst, competing: `DELETE FROM ${secondaryTopics} WHERE version_id = ${version(6)}`,
        rejection: "version_child_frozen" });
      assert.equal(await scalar(admin, versionStatus(6)), "withdrawn");
      assert.deepEqual(await scalar(admin, `SELECT array_agg(subtopic_id ORDER BY position) AS value
        FROM ${secondaryTopics} WHERE version_id = ${version(6)}`), ["test_angles", "test_lines", "test_solids"]);
    });
  } finally {
    await Promise.all([first, second, editorFirst, editorSecond].map((client) => client?.end()));
  }
  await check("sessões editoriais são encerradas e liberam as travas", async () => {
    const deadline = performance.now() + 2_000;
    let remaining;
    do {
      remaining = await scalar(admin, `
        SELECT count(*)::int AS value FROM pg_stat_activity WHERE pid = ANY($1::int[])
      `, [[...pids.values()]]);
      if (remaining === 0) break;
      await wait(20);
    } while (performance.now() < deadline);
    assert.equal(remaining, 0);
  });
  console.log(`Concorrência editorial: ${passed} testes de integração aprovados.`);
}
