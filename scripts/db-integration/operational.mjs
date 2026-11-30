import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { connectQuestionBankLogin } from "./privileges.mjs";
import { requireLocal } from "../check-local-db-network.mjs";

const version = (number) => `md5('version-${number}')::uuid`;
const day = (offset) => `md5('day-${offset}')::uuid`;
const scalar = async (client, sql, values) => (await client.query(sql, values)).rows[0].value;

export async function testOperationalAccess(admin, logins) {
  let editor;
  let reader;
  let grader;
  let checks = 0;
  const check = async (label, exercise) => {
    try {
      await exercise();
    } catch (error) {
      requireLocal(false, `Acesso operacional: ${label} (${error.code ?? "asserção"}: ${error.message}).`);
    }
    checks++;
    console.log(`  ok - ${label}`);
  };

  try {
    editor = await connectQuestionBankLogin(admin, logins[1]);
    reader = await connectQuestionBankLogin(admin, logins[2]);
    grader = await connectQuestionBankLogin(admin, logins[3]);
    const read = () => scalar(reader, "SELECT challenge_access.read_today() AS value");
    const grade = (itemId, alternative) => scalar(grader, "SELECT challenge_access.grade_item($1, $2) AS value",
      [itemId, alternative]);
    const ids = await admin.query(`SELECT md5(seed)::uuid AS id
      FROM unnest($1::text[]) WITH ORDINALITY AS seeds(seed, ordinal) ORDER BY ordinal`,
    [["day-0", "0:editorial-1", "0:editorial-2", "0:editorial-3", "-1:editorial-4",
      "10:editorial-7", "20:editorial-9", "asset-1", "asset-2", "missing", "version-1"]]);
    const [currentId, easyId, mediumId, hardId, pastId, futureId, draftId, presentationAsset, solutionAsset,
      missingId, versionId] = ids.rows.map(({ id }) => id);

    await admin.query(readFileSync(new URL("./operational-fixtures.sql", import.meta.url), "utf8"));
    await editor.query("SELECT question_editorial.approve_version(id) FROM question_catalog.question_versions WHERE status = 'draft'");
    await admin.query(`
      INSERT INTO challenge_admin.daily_challenge_items (id, challenge_id, version_id, question_id, difficulty)
      SELECT md5(offset_days || ':' || v.question_id)::uuid, md5('day-' || offset_days)::uuid,
        v.id, v.question_id, v.difficulty
      FROM question_catalog.question_versions v
      JOIN (VALUES (0, 1, 3), (10, 7, 9)) AS days(offset_days, first_id, last_id)
        ON split_part(v.question_id, '-', 2)::int BETWEEN first_id AND last_id;
      SELECT challenge_admin.publish_challenge(${day(10)});
      INSERT INTO challenge_admin.daily_challenges (id, challenge_date, status)
        VALUES (${day(130)}, challenge_admin.logical_date() + 130, 'draft');
      INSERT INTO challenge_admin.daily_challenge_items (id, challenge_id, version_id, question_id, difficulty)
      SELECT md5('20:' || question_id)::uuid, ${day(130)}, id, question_id, difficulty
      FROM question_catalog.question_versions WHERE id = ${version(9)}`);
    await check("rascunho de hoje, publicação passada e publicação futura ficam indisponíveis", async () => {
      assert.equal(await read(), null);
      for (const item of [easyId, pastId, futureId, draftId]) assert.equal(await grade(item, "option-1"), null);
    });

    await reader.query("BEGIN");
    await grader.query("BEGIN");
    await reader.query("SELECT transaction_timestamp(), txid_current_snapshot()");
    await grader.query("SELECT transaction_timestamp(), txid_current_snapshot()");
    await check("publicação posterior é visível em transações READ COMMITTED abertas antes dela", async () => {
      await editor.query(`SELECT challenge_admin.publish_challenge(${day(0)})`);
      assert.equal((await read()).challengeId, currentId);
      assert.ok(await grade(easyId, "option-2"));
    });

    await check("data de Brasília independe do fuso da sessão e a conversão respeita a meia-noite", async () => {
      const date = await scalar(admin, "SELECT challenge_admin.logical_date()::text AS value");
      for (const client of [reader, grader]) {
        await client.query("SET LOCAL TIME ZONE 'Pacific/Kiritimati'");
        if (await scalar(client, "SELECT CURRENT_DATE::text AS value") === date) {
          await client.query("SET LOCAL TIME ZONE 'Etc/GMT+12'");
        }
        assert.notEqual(await scalar(client, "SELECT CURRENT_DATE::text AS value"), date);
      }
      assert.equal((await read()).date, date);
      assert.ok(await grade(easyId, "option-2"));
      const instants = await admin.query(`
        SELECT challenge_admin.logical_date_at(at_time)::text AS date FROM (VALUES
          ('2026-12-01 02:59:59.999999+00'::timestamptz),
          ('2026-12-01 03:00:00+00'::timestamptz),
          ('2026-12-01 03:00:00.000001+00'::timestamptz)
        ) AS boundary(at_time) ORDER BY at_time`);
      assert.deepEqual(instants.rows.map(({ date }) => date), ["2026-11-30", "2026-12-01", "2026-12-01"]);
      const functions = await admin.query(`
        SELECT prosrc FROM pg_proc WHERE oid IN ('challenge_access.read_today()'::regprocedure,
          'challenge_access.grade_item(uuid, text)'::regprocedure)`);
      for (const { prosrc } of functions.rows) {
        assert.equal(prosrc.match(/clock_timestamp\(\)/g)?.length, 1);
        assert.match(prosrc, /logical_date_at\(clock_timestamp\(\)\)/);
        assert.doesNotMatch(prosrc, /\b(current_timestamp|current_date|transaction_timestamp|now)\b/i);
      }
    });
    await check("a leitura entrega exatamente três dificuldades e projeta conteúdo e atribuição", async () => {
      const result = await read();
      assert.deepEqual(Object.keys(result).sort(), ["challengeId", "date", "items"]);
      assert.deepEqual(result.items.map(({ itemId, difficulty }) => [itemId, difficulty]),
        [[easyId, "easy"], [mediumId, "medium"], [hardId, "hard"]]);
      const [easy] = result.items;
      assert.deepEqual(easy.statement, [
        { kind: "text", text: "Enunciado" },
        { kind: "math", latex: "1+1" },
        { kind: "table", headers: ["Coluna", "Valor"], rows: [["A", "1"], ["B", "2"]] },
        { kind: "image", assetId: presentationAsset, alt: "Figura", caption: "Legenda",
          resource: { mimeType: "image/png", width: 1, height: 1, sourceLabel: "Interna" } },
      ]);
      assert.deepEqual(easy.alternatives, [
        { id: "GABARITO_SENTINELA", content: [{ kind: "text", text: "Alternativa" }] },
        { id: "option-2", content: [{ kind: "text", text: "Alternativa" }] },
      ]);
      assert.deepEqual(easy.attribution, { kind: "authorial", author: "Autoria de teste" });
      assert.equal(easy.support.content[0].assetId, presentationAsset);
      const raw = JSON.stringify(result);
      assert.equal(raw.match(/GABARITO_SENTINELA/g)?.length, 1);
      for (const sentinel of ["SEGREDO_", "approved.png", "solution.png", solutionAsset,
        "correctAlternativeId", "solution", "versionId", "questionId", "objectKey"]) {
        assert.ok(!raw.includes(sentinel), sentinel);
      }
      assert.equal(await scalar(admin, `SELECT challenge_access.project_content(
        '[{"kind":"table","headers":["A"],"rows":[[{"text":"SEGREDO_CELULA"}]]}]', false) AS value`), null);
      assert.equal(await scalar(admin, `SELECT challenge_access.project_content(
        jsonb_build_array(jsonb_build_object('kind','image','assetId',$1::uuid,'alt','Figura')), false) AS value`,
      [solutionAsset]), null);
    });

    await check("correção retorna somente o resultado e a resolução projetada do item", async () => {
      const solution = [
        { kind: "text", text: "SEGREDO_RESOLUCAO" },
        { kind: "image", assetId: solutionAsset, alt: "Diagrama",
          resource: { mimeType: "image/png", width: 1, height: 1, sourceLabel: "Interna" } },
      ];
      for (const [option, correct] of [["GABARITO_SENTINELA", true], ["option-2", false]]) {
        assert.deepEqual(await grade(easyId, option), { correct, correctAlternativeId: "GABARITO_SENTINELA", solution });
      }
      for (const [item, option] of [[easyId, "option-foreign"], [easyId, ""], [easyId, "'; SELECT 1"],
        [easyId, null], [null, "option-1"], [futureId, "option-1"], [pastId, "option-1"],
        [draftId, "option-1"], [missingId, "option-1"], [versionId, "option-1"]]) {
        assert.equal(await grade(item, option), null);
      }
    });
    await reader.query("ROLLBACK");
    await grader.query("ROLLBACK");

    await check("as duas funções rejeitam isolamentos incompatíveis com erro estável", async () => {
      for (const isolation of ["READ UNCOMMITTED", "REPEATABLE READ", "SERIALIZABLE"]) {
        for (const [client, call] of [[reader, read], [grader, () => grade(easyId, "option-2")]]) {
          await client.query(`BEGIN ISOLATION LEVEL ${isolation}`);
          try {
            await assert.rejects(call(), { code: "0A000", message: "challenge_requires_read_committed" });
          } finally {
            await client.query("ROLLBACK");
          }
        }
      }
    });

    await check("leitura não devolve composição parcial e o editor consolida com trigger no COMMIT", async () => {
      await admin.query(`
        INSERT INTO question_catalog.questions (id) VALUES ('operational-a');
        INSERT INTO question_editorial.question_duplicate_candidates (question_low_id, question_high_id, reason, status)
          VALUES ('editorial-3', 'operational-a', 'Triagem', 'pending')`);
      assert.equal(await read(), null);
      assert.equal(await grade(hardId, "option-1"), null);
      assert.ok(await grade(mediumId, "option-1"));
      await editor.query("BEGIN");
      await editor.query("SELECT question_editorial.consolidate_questions('editorial-3', 'operational-a', 'editorial-3', 'Revisor')");
      assert.equal(await read(), null);
      assert.equal((await editor.query("COMMIT")).command, "COMMIT");
      assert.equal((await read()).items.length, 3);
    });

    await check("SET CONSTRAINTS e objetos temporários homônimos preservam o resultado", async () => {
      await admin.query(`
        INSERT INTO question_catalog.questions (id) VALUES ('operational-b'), ('operational-c');
        INSERT INTO question_editorial.question_duplicate_candidates (question_low_id, question_high_id, reason, status)
          VALUES ('operational-b', 'operational-c', 'Triagem', 'pending');
        GRANT TEMP ON DATABASE ${admin.database} TO ensinamath_editor, ensinamath_read, ensinamath_grading`);
      try {
        for (const client of [editor, reader, grader]) {
          await client.query(`BEGIN; SET LOCAL search_path = pg_temp, public, pg_catalog;
            CREATE TEMP TABLE questions (fake text) ON COMMIT DROP;
            CREATE TEMP TABLE question_answers (fake text) ON COMMIT DROP;
            CREATE TEMP TABLE daily_challenges (fake text) ON COMMIT DROP;
            CREATE TEMP TABLE previous_questions (fake text) ON COMMIT DROP;
            CREATE TEMP TABLE next_questions (fake text) ON COMMIT DROP`);
        }
        await editor.query("SELECT question_editorial.consolidate_questions('operational-b', 'operational-c', 'operational-b', 'Revisor')");
        await editor.query("SET CONSTRAINTS question_editorial.duplicate_confirmation IMMEDIATE");
        assert.equal((await editor.query("COMMIT")).command, "COMMIT");
        assert.equal((await read()).challengeId, currentId);
        assert.equal((await grade(easyId, "option-2")).correct, false);
      } finally {
        await Promise.all([editor, reader, grader].map((client) => client.query("ROLLBACK")));
        await admin.query(`REVOKE TEMP ON DATABASE ${admin.database} FROM ensinamath_editor, ensinamath_read, ensinamath_grading`);
      }
    });

    await check("retirada de apoio compartilhado é atômica também em rollback", async () => {
      await editor.query("BEGIN");
      await editor.query("SELECT question_editorial.withdraw_support(md5('support')::uuid, 'Teste de rollback')");
      assert.equal(await scalar(editor, `SELECT status AS value FROM challenge_admin.daily_challenges WHERE id = ${day(0)}`),
        "withdrawn");
      assert.equal((await read()).challengeId, currentId);
      assert.ok(await grade(easyId, "option-2"));
      await assert.rejects(editor.query("SELECT 1 / 0"), { code: "22012" });
      assert.equal((await editor.query("ROLLBACK")).command, "ROLLBACK");
      assert.equal((await read()).challengeId, currentId);
      assert.ok(await grade(easyId, "option-2"));
    });

    await check("retirada confirmada de recurso compartilhado invalida leitura e correção em sessões antigas", async () => {
      for (const client of [editor, reader, grader]) await client.query("BEGIN");
      assert.equal((await read()).challengeId, currentId);
      assert.ok(await grade(easyId, "option-2"));
      await editor.query("SELECT question_editorial.withdraw_asset(md5('asset-1')::uuid, 'Retirada de recurso')");
      assert.equal((await read()).items.length, 3);
      assert.ok(await grade(easyId, "option-2"));
      assert.equal((await editor.query("COMMIT")).command, "COMMIT");
      assert.equal(await read(), null);
      assert.equal(await grade(easyId, "option-2"), null);
      assert.equal(await grade(mediumId, "option-1"), null);
      await reader.query("ROLLBACK");
      await grader.query("ROLLBACK");
      assert.equal(await scalar(editor, `SELECT count(*)::int AS value FROM question_catalog.question_versions
        WHERE id IN (${version(1)}, ${version(4)}) AND status = 'withdrawn'`), 2);
    });

    await check("as operações editoriais devolvem violações de domínio com SQLSTATE 23514", async () => {
      await assert.rejects(editor.query(`SELECT question_editorial.approve_version(${version(1)})`),
        { code: "23514", message: "approval_requires_draft" });
      await assert.rejects(editor.query(`SELECT challenge_admin.publish_challenge(${day(130)})`),
        { code: "23514", message: "publication_item_count" });
      await editor.query(`
        SELECT question_editorial.withdraw_version(${version(5)}, 'Retirada avulsa');
        SELECT question_editorial.revoke_source(${version(6)}, 'Direitos revogados');
        SELECT challenge_admin.withdraw_challenge(${day(10)}, 'Cancelamento');
        SELECT question_editorial.withdraw_support(md5('support')::uuid, 'Retirada de apoio')`);
      assert.equal(await scalar(editor, `SELECT permission_status AS value FROM question_editorial.question_sources
        WHERE version_id = ${version(6)}`), "denied");
      assert.equal(await grade(futureId, "option-1"), null);
    });
    console.log(`Acesso operacional, temporal e concorrente: ${checks} testes aprovados.`);
  } finally {
    await Promise.all([editor?.end(), reader?.end(), grader?.end()]);
  }
}
