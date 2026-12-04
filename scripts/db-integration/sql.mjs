import { copyFileSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { join } from "node:path";
import { requireLocal } from "../check-local-db-network.mjs";
import { testOperationalAccess } from "./operational.mjs";
import { testIngestion } from "./ingestion.mjs";
import { editorialEntries, questionBankData, questionBankDefinitions, questionBankInventory, reportInventory,
  testQuestionBankPrivileges, verifyIngestionProvisioning } from "./privileges.mjs";

const migrationsPath = join(import.meta.dirname, "../../supabase/migrations");
const suitesPath = join(import.meta.dirname, "../../supabase/tests");

export function verifyTap(output, planned) {
  const lines = output.split(/\r?\n/);
  const assertions = lines.filter((line) => /^(?:not )?ok\b/.test(line));
  requireLocal(lines.filter((line) => /^1\.\./.test(line)).join() === `1..${planned}` &&
    assertions.length === planned && assertions.every((line, index) =>
      line.startsWith(`ok ${index + 1} - `) && !/#\s*(?:SKIP|TODO)\b/i.test(line)) &&
    !lines.some((line) => /^(Bail out!|# Looks like)/i.test(line)) &&
    lines.at(-1) === "ensinamath-pgtap-complete",
  "A execução pgTAP falhou ou produziu um plano incompleto.");
}

export async function testMigrationsAndTap({ run, admin, workdir, cli, assertTarget, docker, id, logins, openUpgrade }) {
  const invoke = (args, label) => {
    const result = cli(args);
    const sqlState = /SQLSTATE ([A-Z0-9]{5})/.exec(result.stderr ?? "")?.[1];
    requireLocal(result.status === 0,
      `Supabase CLI falhou em ${label} (saída ${result.status ?? "indisponível"}${sqlState ? `, SQLSTATE ${sqlState}` : ""}).`);
    return result;
  };
  requireLocal(invoke(["--version"], "versão").stdout.trim() === "3.4.0", "Use a Supabase CLI local 3.4.0.");
  const remote = `--remote=${run.urls.admin}`;
  const target = async (args, label, destination = remote) => {
    await assertTarget();
    const { stdout, stderr } = invoke([...args, destination], label);
    return stdout + stderr;
  };
  const path = join(workdir, "supabase", "migrations");
  const makeMigration = (name, sql) => {
    invoke(["migration", "new", name], "migration new");
    const file = readdirSync(path).find((file) => new RegExp(`^\\d{14}_${name}\\.sql$`).test(file));
    requireLocal(file, "A CLI não criou o arquivo de migração esperado.");
    writeFileSync(join(path, file), sql);
    return file;
  };
  const value = async (text) => (await admin.query(text)).rows[0].value;
  const historyRows = async (client) => (await client.query("SELECT version, name, statements FROM supabase_migrations.schema_migrations ORDER BY version")).rows;
  const history = async (client = admin) => (await client.query("SELECT to_regclass('supabase_migrations.schema_migrations') AS ledger"))
    .rows[0].ledger ? (await historyRows(client)).map(({ version, name }) => `${version}_${name}.sql`) : [];
  // This comparison follows the historical pre-Auth migration window. The managed runner checks later migrations.
  const definitive = readdirSync(migrationsPath).filter((file) => file.endsWith(".sql")
    && file < "20261203120000_study_answers.sql").sort();
  requireLocal(definitive.length === 16 && definitive.every((file) => /^\d{14}_[a-z0-9_]+\.sql$/.test(file)),
    "Os arquivos de migração definitivos estão ausentes ou têm nomes inválidos.");
  const legacy = definitive.slice(0, 5);
  const ownership = definitive[5];
  const operational = definitive[6];
  const taxonomy = "20261201120200_question_taxonomy_structure.sql";
  const activation = "20261201120300_activate_question_taxonomy.sql";
  const ingestion = "20261201120400_question_ingestion.sql";
  const mathReview = "20261202120500_question_math_review_methods.sql";
  requireLocal(ownership?.endsWith("_question_bank_ownership.sql"), "Migração de ownership ausente.");
  requireLocal(operational?.endsWith("_question_bank_operational_access.sql"), "Migração operacional ausente.");
  requireLocal(definitive[10] === taxonomy, "Migração estrutural da taxonomia ausente.");
  requireLocal(definitive[11] === activation, "Migração de ativação da taxonomia ausente.");
  requireLocal(definitive[12] === ingestion, "Migração de ingestão ausente.");
  requireLocal(definitive[13] === mathReview, "Migração dos métodos de revisão matemática ausente.");
  const calendar = "20261202120600_daily_calendar_planning.sql";
  requireLocal(definitive[14] === calendar, "Migração do calendário ausente.");
  const subjectProjection = "20261202120700_challenge_subject_projection.sql";
  requireLocal(definitive[15] === subjectProjection, "Migração da projeção de assunto ausente.");
  const vocabulary = JSON.parse(readFileSync(join(import.meta.dirname, "../../docs/editorial/mathematical-taxonomy-v1.0.json"), "utf8"));
  const seed = readFileSync(join(migrationsPath, activation), "utf8").match(/DO \$seed_taxonomy\$[\s\S]+?\$seed_taxonomy\$;/)?.[0];
  requireLocal(seed, "Bloco versionado de carga ausente.");
  const map = readFileSync(join(import.meta.dirname, "taxonomy-legacy-map.sql"), "utf8");
  const backfill = readFileSync(join(import.meta.dirname, "../../supabase/maintenance/taxonomy-legacy-backfill.sql"), "utf8");
  const byId = (left, right) => Buffer.compare(Buffer.from(left.id), Buffer.from(right.id));
  const verifyVocabulary = async (client) => {
    const subjects = vocabulary.map(({ id, label }) => ({ id, label, deactivated_at: null })).sort(byId);
    const subtopics = vocabulary.flatMap((subject) => subject.subtopics.map(({ id, label }) =>
      ({ id, label, subject_id: subject.id, deactivated_at: null }))).sort(byId);
    assert.equal(subjects.length, 17);
    assert.equal(subtopics.length, 111);
    assert.deepEqual((await client.query('SELECT * FROM question_catalog.subjects ORDER BY id COLLATE "C"')).rows, subjects);
    assert.deepEqual((await client.query('SELECT * FROM question_catalog.subtopics ORDER BY id COLLATE "C"')).rows, subtopics);
  };
  const migrator = logins[0];
  const restrictedRemote = (database) =>
    `--remote=postgresql://${migrator.user}:${migrator.password}@${migrator.host}:${migrator.port}/${database}`;
  const restricted = restrictedRemote(migrator.database);
  const applyOperational = async (client, files = definitive.slice(6)) => {
    const destination = restrictedRemote(client.database);
    for (const file of files) {
      const previous = await historyRows(client);
      copy(file);
      const plan = await target(["db", "push", "--skip-vault", "--dry-run"], "dry-run operacional restrito", destination);
      requireLocal(plan.includes(file) && !plan.includes(ownership), "O dry-run operacional restrito divergiu.");
      assert.deepEqual(await historyRows(client), previous);
      await target(["db", "push", "--skip-vault"], "db push operacional restrito", destination);
      assert.deepEqual((await historyRows(client)).slice(0, -1), previous);
      assert.equal((await history(client)).at(-1), file);
      console.log(`Migração ${file} aplicada como ensinamath_migrator.`);
    }
  };
  mkdirSync(path);
  const copy = (file) => copyFileSync(join(migrationsPath, file), join(path, file));
  for (const file of legacy) copy(file);

  const upgrade = await openUpgrade();
  let upgradedInventory;
  let upgradedDefinitions;
  try {
    const upgradeRemote = `${remote}_upgrade`;
    await target(["db", "push", "--skip-vault"], "db push das cinco migrações legadas", upgradeRemote);
    assert.deepEqual(await history(upgrade), legacy);
    const existingHistory = await historyRows(upgrade);
    const initialInventory = await questionBankInventory(upgrade);
    reportInventory("legado", initialInventory);
    await upgrade.query(readFileSync(join(import.meta.dirname, "editorial-fixtures.sql"), "utf8"));
    await upgrade.query(`
      SELECT question_editorial.approve_version(id) FROM question_catalog.question_versions
        WHERE question_id IN ('editorial-4', 'editorial-5', 'editorial-6');
      INSERT INTO challenge_admin.daily_challenge_items (id, challenge_id, version_id, question_id, difficulty)
      SELECT md5('-1:' || question_id)::uuid, md5('day--1')::uuid, id, question_id, difficulty
      FROM question_catalog.question_versions WHERE question_id IN ('editorial-4', 'editorial-5', 'editorial-6');
      SELECT challenge_admin.publish_challenge(md5('day--1')::uuid);
      -- Approved under the legacy validator with a ragged table the public projection rejects.
      INSERT INTO question_catalog.questions (id) VALUES ('legacy-100');
      INSERT INTO question_catalog.question_versions
        (id, question_id, version_no, difficulty, subject, subtopic, statement, content_format,
         status, math_reviewer_ref, math_reviewed_at, math_review_evidence)
      VALUES (md5('legacy-100')::uuid, 'legacy-100', 1, 'hard', 'Tema', 'Subtema',
        '[{"kind":"table","headers":["A","B"],"rows":[["1"]]}]', 1, 'draft', 'Revisor', now(), 'Ficha');
      INSERT INTO question_catalog.question_alternatives (version_id, id, position, content)
      SELECT md5('legacy-100')::uuid, 'option-' || pos, pos, '[{"kind":"text","text":"Alternativa"}]'
      FROM generate_series(1, 2) AS pos;
      INSERT INTO question_grading.question_answers (version_id, correct_alternative_id, solution)
      VALUES (md5('legacy-100')::uuid, 'option-1', '[{"kind":"text","text":"Resolução"}]');
      INSERT INTO question_editorial.question_sources
        (version_id, kind, permission_status, permission_evidence, provenance_reviewer_ref, provenance_reviewed_at)
      VALUES (md5('legacy-100')::uuid, 'authorial', 'permitted', 'Ficha', 'Revisor', now());
      SELECT question_editorial.approve_version(md5('legacy-100')::uuid)
    `);
    const before = await questionBankData(upgrade);
    const definitions = await questionBankDefinitions(upgrade);
    assert.equal(before.length, 10);
    assert.equal(before.reduce((count, [, records]) => count + records.length, 0), 80);
    copy(ownership);
    const plan = await target(["db", "push", "--skip-vault", "--dry-run"], "dry-run da atualização", upgradeRemote);
    requireLocal(plan.includes(ownership) && legacy.every((file) => !plan.includes(file)),
      "O dry-run da atualização divergiu.");
    await target(["db", "push", "--skip-vault"], "db push da atualização", upgradeRemote);
    assert.deepEqual(await history(upgrade), [...legacy, ownership]);
    assert.deepEqual((await historyRows(upgrade)).slice(0, 5), existingHistory);
    assert.deepEqual(await questionBankData(upgrade), before);
    assert.deepEqual(await questionBankDefinitions(upgrade), definitions);
    const closedInventory = await questionBankInventory(upgrade);
    await applyOperational(upgrade, definitive.slice(6, 8));
    assert.deepEqual(await questionBankData(upgrade), before);
    const operationalDefinitions = await questionBankDefinitions(upgrade);
    const unchangedDefinitions = operationalDefinitions.filter(({ relation, name }) => relation !== "challenge_access" &&
      name !== "question_editorial.check_duplicate_confirmation()").map((definition) =>
      editorialEntries.some((signature) => signature.replaceAll(", ", ",") === definition.name)
        ? { ...definition, definition: definition.definition.replace(/\s+SECURITY DEFINER\b/, "") }
        : definition);
    const expectedDefinitions = definitions.filter(({ name }) => name !== "question_editorial.check_duplicate_confirmation()");
    const changedDefinition = expectedDefinitions.find((entry, index) =>
      JSON.stringify(entry) !== JSON.stringify(unchangedDefinitions[index]));
    requireLocal(!changedDefinition && unchangedDefinitions.length === expectedDefinitions.length,
      `Definição anterior divergiu: ${changedDefinition?.name ?? "quantidade"}.`);
    await applyOperational(upgrade, definitive.slice(8, 10));
    assert.deepEqual(await questionBankData(upgrade), before);
    const contentDefinitions = await questionBankDefinitions(upgrade);
    const changedByContentMigrations = ({ kind, name }) =>
      (kind === "index" && name === "question_duplicate_candidates_pending_idx") ||
      (kind === "routine" && name === "question_editorial.validate_content(jsonb,boolean)");
    assert.deepEqual(contentDefinitions.filter((definition) => !changedByContentMigrations(definition)),
      operationalDefinitions.filter((definition) => !changedByContentMigrations(definition)));
    assert.equal(contentDefinitions.filter(changedByContentMigrations).length, 2);
    // The legacy approved version stays intact, but the aligned validator blocks scheduling it.
    await upgrade.query("BEGIN");
    try {
      await assert.rejects(upgrade.query(`INSERT INTO challenge_admin.daily_challenge_items
        (id, challenge_id, version_id, question_id, difficulty)
        VALUES (md5('legacy-100-item')::uuid, md5('day-170')::uuid, md5('legacy-100')::uuid, 'legacy-100', 'hard')`),
      (error) => error.code === "23514" && error.message === "content_block_invalid");
    } finally {
      await upgrade.query("ROLLBACK");
    }
    const retainedHistory = await historyRows(upgrade);
    await applyOperational(upgrade, [taxonomy]);
    assert.deepEqual((await historyRows(upgrade)).slice(0, -1), retainedHistory);
    upgradedDefinitions = await questionBankDefinitions(upgrade);
    const definitionKey = ({ kind, relation, name }) => JSON.stringify([kind, relation, name]);
    const existingKeys = new Set(contentDefinitions.map(definitionKey));
    assert.deepEqual(upgradedDefinitions.filter((definition) => existingKeys.has(definitionKey(definition))), contentDefinitions);
    const beforeActivation = await questionBankData(upgrade);
    const structuralDefinitions = upgradedDefinitions;
    const beforeActivationHistory = await historyRows(upgrade);
    const versionGuards = async () => (await upgrade.query(`SELECT tgname, tgenabled FROM pg_catalog.pg_trigger
      WHERE tgrelid = 'question_catalog.question_versions'::regclass ORDER BY tgname`)).rows;
    const expectedGuards = await versionGuards();
    assert.ok(expectedGuards.some(({ tgname, tgenabled }) => tgname === "zz_version_guard" && tgenabled === "O"));
    const checkMaintenanceState = async () => {
      assert.deepEqual(await versionGuards(), expectedGuards);
      assert.equal((await upgrade.query("SELECT to_regclass('pg_temp.legacy_taxonomy_map') AS map")).rows[0].map, null);
      assert.deepEqual(await historyRows(upgrade), beforeActivationHistory);
    };
    copy(activation);
    await assertTarget();
    const unmapped = cli(["db", "push", "--skip-vault", restrictedRemote(upgrade.database)]);
    const failure = (unmapped.stderr + unmapped.stdout).match(/ERROR: [^\r\n]*\(SQLSTATE [0-9A-Z]{5}\)/)?.[0];
    requireLocal(unmapped.status > 0 && /taxonomy_legacy_mapping_required/.test(unmapped.stdout + unmapped.stderr),
      `Resultado inesperado ao ativar sem mapa (saída ${unmapped.status ?? "indisponível"}${failure ? `, ${failure}` : ""}).`);
    assert.deepEqual(await historyRows(upgrade), beforeActivationHistory);
    assert.deepEqual(await questionBankData(upgrade), beforeActivation);
    const beginMaintenance = (adjustMap = "") => upgrade.query(`BEGIN ISOLATION LEVEL READ COMMITTED;
      ${map}\n${adjustMap}
      GRANT SELECT ON pg_temp.legacy_taxonomy_map TO ensinamath_owner;
      SET LOCAL ROLE ensinamath_owner;
      ${seed}`);
    const maintain = async (adjustMap = "", afterBackfill = "") => {
      await beginMaintenance(adjustMap);
      await upgrade.query(backfill);
      if (afterBackfill) await upgrade.query(afterBackfill);
      await upgrade.query("COMMIT");
    };
    for (const [adjustment, rejection, afterBackfill] of [
      ["DELETE FROM pg_temp.legacy_taxonomy_map WHERE version_id = md5('version-9')::uuid;", { message: "taxonomy_legacy_mapping_mismatch" }],
      ["INSERT INTO pg_temp.legacy_taxonomy_map VALUES (md5('version-unknown')::uuid, 'Tema', 'Subtema', 'triangles');", { message: "taxonomy_legacy_mapping_mismatch" }],
      ["INSERT INTO pg_temp.legacy_taxonomy_map SELECT * FROM pg_temp.legacy_taxonomy_map LIMIT 1;", { code: "23505" }],
      [`ALTER TABLE pg_temp.legacy_taxonomy_map DROP CONSTRAINT legacy_taxonomy_map_pkey;
        INSERT INTO pg_temp.legacy_taxonomy_map VALUES (md5('version-9')::uuid, 'Tema', 'Subtema', 'triangles');`,
        { code: "23514", message: "taxonomy_legacy_duplicate_version" }],
      ["UPDATE pg_temp.legacy_taxonomy_map SET expected_subtopic = 'Rótulo incorreto' WHERE version_id = md5('version-9')::uuid;", { message: "taxonomy_legacy_mapping_mismatch" }],
      ["UPDATE pg_temp.legacy_taxonomy_map SET subtopic_id = 'test_unknown' WHERE version_id = md5('version-9')::uuid;", { code: "23503" }],
      ["", { code: "22012" }, "SELECT 1 / 0;"],
    ]) {
      await assert.rejects(maintain(adjustment, afterBackfill), rejection);
      await upgrade.query("ROLLBACK");
      assert.deepEqual(await questionBankData(upgrade), beforeActivation);
      assert.deepEqual(await questionBankDefinitions(upgrade), structuralDefinitions);
      await checkMaintenanceState();
    }
    await beginMaintenance("DELETE FROM pg_temp.legacy_taxonomy_map WHERE version_id = md5('version-9')::uuid;");
    try {
      await upgrade.query(`UPDATE question_catalog.question_versions SET primary_subtopic_id = 'triangles'
        WHERE id = md5('version-9')::uuid;
        SELECT question_editorial.withdraw_version(md5('version-8')::uuid, 'Retirada de teste')`);
      const sample = async () => (await upgrade.query(`SELECT to_jsonb(v) AS version
        FROM question_catalog.question_versions v WHERE question_id IN ('editorial-8', 'editorial-9')
        ORDER BY question_id`)).rows.map(({ version }) => version);
      const [withdrawn, alreadyClassified] = await sample();
      assert.equal(withdrawn.status, "withdrawn");
      assert.equal(withdrawn.primary_subtopic_id, null);
      assert.equal(alreadyClassified.primary_subtopic_id, "triangles");
      await upgrade.query(backfill);
      assert.deepEqual(await sample(), [{ ...withdrawn, primary_subtopic_id: "areas_and_perimeters" }, alreadyClassified]);
    } finally {
      await upgrade.query("ROLLBACK");
    }
    assert.deepEqual(await questionBankData(upgrade), beforeActivation);
    await checkMaintenanceState();
    await maintain();
    await checkMaintenanceState();
    const mapped = await questionBankData(upgrade);
    await assert.rejects(maintain("UPDATE pg_temp.legacy_taxonomy_map SET subtopic_id = 'triangles';"),
      { message: "taxonomy_legacy_mapping_mismatch" });
    await upgrade.query("ROLLBACK");
    assert.deepEqual(await questionBankData(upgrade), mapped);
    await checkMaintenanceState();
    await applyOperational(upgrade, [activation]);
    assert.deepEqual(await history(upgrade), definitive.slice(0, 12));
    await verifyVocabulary(upgrade);
    upgradedDefinitions = await questionBankDefinitions(upgrade);
    const taxonomyGuard = ({ name }) => name === "question_editorial.guard_primary_taxonomy()";
    assert.deepEqual(upgradedDefinitions.filter((definition) => !taxonomyGuard(definition)),
      structuralDefinitions.filter((definition) => !taxonomyGuard(definition)));
    const dataWithTaxonomy = new Map(await questionBankData(upgrade));
    for (const [table, records] of before) {
      const updated = dataWithTaxonomy.get(table);
      if (table === "question_catalog.question_versions") {
        assert.deepEqual(updated.map(({ row }) => {
          const { primary_subtopic_id, ...legacyVersion } = JSON.parse(row);
          assert.equal(primary_subtopic_id, "areas_and_perimeters");
          return legacyVersion;
        }), records.map(({ row }) => JSON.parse(row)));
      } else {
        assert.deepEqual(updated, records);
      }
      dataWithTaxonomy.delete(table);
    }
    assert.deepEqual(dataWithTaxonomy.get("question_editorial.question_version_secondary_topics"), []);
    console.log("Taxonomia: catálogo idêntico ao JSON, seis mapas rejeitados, falha após preenchimento revertida, reclassificação recusada e dez versões preenchidas.");
    const beforeIngestion = await questionBankData(upgrade);
    const taxonomyDefinitions = upgradedDefinitions;
    await applyOperational(upgrade, [ingestion]);
    assert.deepEqual(await history(upgrade), definitive.slice(0, 13));
    assert.deepEqual(await questionBankData(upgrade), beforeIngestion);
    await verifyIngestionProvisioning(upgrade);
    upgradedDefinitions = await questionBankDefinitions(upgrade);
    const importer = ({ kind, name }) => kind === "routine" && name === "question_editorial.import_draft(jsonb,text)";
    assert.equal(upgradedDefinitions.filter(importer).length, 1);
    assert.deepEqual(upgradedDefinitions.filter((definition) => !importer(definition)), taxonomyDefinitions);
    const beforeMathReview = upgradedDefinitions;
    const originalTables = new Map(beforeIngestion);
    const mathReviewChange = (definition) => importer(definition) || definition.name === "question_versions_math_review_check";
    const existingIngestionHistory = await historyRows(upgrade);
    await applyOperational(upgrade, [mathReview]);
    assert.deepEqual(await history(upgrade), definitive.slice(0, 14));
    assert.deepEqual((await historyRows(upgrade)).slice(0, -1), existingIngestionHistory);
    for (const [table, records] of await questionBankData(upgrade)) {
      const previous = originalTables.get(table);
      if (table === "question_catalog.question_versions") {
        assert.deepEqual(records.map(({ row }) => {
          const { math_review_methods, ...existing } = JSON.parse(row);
          assert.equal(math_review_methods, null);
          return existing;
        }), previous.map(({ row }) => JSON.parse(row)));
      } else {
        assert.deepEqual(records, previous);
      }
    }
    upgradedDefinitions = await questionBankDefinitions(upgrade);
    assert.deepEqual(upgradedDefinitions.filter((definition) => !mathReviewChange(definition)),
      beforeMathReview.filter((definition) => !mathReviewChange(definition)));
    const beforeCalendar = await questionBankData(upgrade);
    await applyOperational(upgrade, [calendar, subjectProjection]);
    assert.deepEqual(await history(upgrade), definitive);
    assert.deepEqual(await questionBankData(upgrade), beforeCalendar);
    upgradedDefinitions = await questionBankDefinitions(upgrade);
    upgradedInventory = await questionBankInventory(upgrade);
    assert.deepEqual(upgradedInventory.defaults.filter(({ creator }) => creator !== "ensinamath_ingest_exec"), closedInventory.defaults);
    assert.deepEqual(upgradedInventory.defaults.filter(({ creator }) => creator === "ensinamath_ingest_exec"), [
      { creator: "ensinamath_ingest_exec", scope: "*", kind: "T", acl: ["ensinamath_ingest_exec=U/ensinamath_ingest_exec"] },
      { creator: "ensinamath_ingest_exec", scope: "*", kind: "f", acl: ["ensinamath_ingest_exec=X/ensinamath_ingest_exec"] },
    ]);
    assert.deepEqual(upgradedInventory.memberships, closedInventory.memberships);
    assert.deepEqual(upgradedInventory.shared.filter(({ object }) => object !== "supabase_migrations"),
      initialInventory.shared.filter(({ object }) => object !== "supabase_migrations"));
    const destinations = logins.map((login) => ({ ...login, database: upgrade.database }));
    await testQuestionBankPrivileges(upgrade, destinations, upgradedInventory, "atualização");
    await upgrade.query("BEGIN; SET LOCAL ROLE ensinamath_owner");
    try {
      await assert.rejects(upgrade.query(`UPDATE question_catalog.question_versions SET primary_subtopic_id = 'triangles'
        WHERE id = md5('version-4')::uuid`), { message: "version_frozen" });
    } finally {
      await upgrade.query("ROLLBACK");
    }
    await upgrade.query("BEGIN; SET LOCAL ROLE ensinamath_owner");
    try {
      await upgrade.query(`UPDATE question_catalog.question_versions SET subject = 'Geometria plana', subtopic = 'Áreas e perímetros'
        WHERE id = md5('version-1')::uuid;
        SELECT question_editorial.approve_version(md5('version-1')::uuid)`);
      assert.equal((await upgrade.query("SELECT status FROM question_catalog.question_versions WHERE id = md5('version-1')::uuid"))
        .rows[0].status, "approved");
    } finally {
      await upgrade.query("ROLLBACK");
    }
    console.log(`Atualização: histórico e ${before.reduce((n, [, entries]) => n + entries.length, 0)} registros preservados,
      ${definitions.length} definições anteriores verificadas e aprovação exercitada como ensinamath_owner.`);
    await assertTarget();
    await testOperationalAccess(run, upgrade, destinations, "atualização");
    await testIngestion(upgrade, destinations.find(({ user }) => user === "ensinamath_ingest"), destinations[1], "atualização", workdir);
  } finally {
    await upgrade.end();
  }

  const fixtureSource = readFileSync(join(import.meta.dirname, "fixtures.sql"), "utf8");
  const fixture = makeMigration("integration_fixture", fixtureSource);
  const files = [...definitive, fixture].sort();
  const versions = files.map((file) => file.slice(0, 14));
  requireLocal(new Set(versions).size === files.length, "As versões de migração precisam ser distintas.");
  for (const file of definitive) copy(file);
  const createdTables = () => value(`SELECT count(*)::int AS value FROM pg_catalog.pg_class AS c
    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
    WHERE c.relkind = 'r' AND n.nspname IN
      ('question_catalog', 'question_editorial', 'question_grading', 'challenge_admin', 'fixture_public', 'fixture_private')`);
  requireLocal((await history()).length === 0 && await createdTables() === 0,
    "O destino descartável não está limpo para as migrações.");
  const initial = await target(["migration", "list"], "migration list inicial");
  const listsVersions = (output, count) => versions.every((version) => output.split(/\r?\n/).some((line) =>
    line.match(new RegExp(`\\b${version}\\b`, "g"))?.length === count));
  requireLocal(listsVersions(initial, 1), "A CLI não exibiu todas as migrações pendentes.");
  const dryRun = await target(["db", "push", "--skip-vault", "--dry-run"], "db push --dry-run");
  const offsets = files.map((file) => dryRun.indexOf(file));
  requireLocal(offsets.every((offset, index) => offset > (offsets[index - 1] ?? -1)) &&
    (await history()).length === 0 && await createdTables() === 0,
  "O dry-run não preservou o banco limpo ou não listou as migrações na ordem esperada.");
  // The CLI rejects a pending migration older than the latest version already applied.
  for (const file of [...definitive.slice(6), fixture]) unlinkSync(join(path, file));
  await target(["db", "push", "--skip-vault"], "db push das seis migrações iniciais");
  assert.deepEqual(await history(), [...legacy, ownership]);
  await applyOperational(admin);
  await verifyVocabulary(admin);
  writeFileSync(join(path, fixture), fixtureSource, { flag: "wx" });
  await target(["db", "push", "--skip-vault"], "db push da migração sintética de driver");
  const historyMatches = async () => (await history()).join() === files.join();
  requireLocal(await historyMatches() &&
    await value("SELECT count(*)::int AS value FROM fixture_public.presentation") === 1,
  "O histórico ou os dados da migração aplicada divergem.");
  const applied = await target(["migration", "list"], "migration list após aplicação");
  requireLocal(listsVersions(applied, 2), "A CLI não exibiu todas as versões locais e aplicadas.");
  const noPending = await target(["db", "push", "--skip-vault", "--dry-run"], "db push --dry-run sem pendências");
  requireLocal(files.every((file) => !noPending.includes(file)), "A CLI ainda listou migrações pendentes.");
  await target(["db", "push", "--skip-vault"], "db push sem pendências");
  await target(["migration", "up"], "migration up sem pendências");
  requireLocal(await historyMatches(), "A reaplicação modificou o histórico.");

  await verifyIngestionProvisioning(admin);
  const cleanInventory = await questionBankInventory(admin);
  reportInventory("final", cleanInventory);
  assert.deepEqual(cleanInventory.objects, upgradedInventory.objects);
  assert.deepEqual(cleanInventory.defaults, upgradedInventory.defaults);
  assert.deepEqual(cleanInventory.roles, upgradedInventory.roles);
  assert.deepEqual(cleanInventory.memberships, upgradedInventory.memberships);
  assert.deepEqual(await questionBankDefinitions(admin), upgradedDefinitions);
  const configSource = readFileSync(join(import.meta.dirname, "../../supabase/config.jsonc"), "utf8");
  requireLocal(/"api"\s*:\s*\{\s*"enabled"\s*:\s*false\s*\}/.test(configSource), "A Data API deve permanecer desabilitada.");
  await testQuestionBankPrivileges(admin, logins, cleanInventory, "instalação limpa");

  const invalidSynthetic = makeMigration("invalid_synthetic",
    "CREATE TABLE fixture_private.partial (id int PRIMARY KEY);\nINSERT INTO fixture_private.partial VALUES (1), (1);\n");
  await assertTarget();
  const rejectedSynthetic = cli(["db", "push", "--skip-vault", remote]);
  requireLocal(rejectedSynthetic.status > 0 && /23505|duplicate key/i.test(rejectedSynthetic.stdout + rejectedSynthetic.stderr)
    && await historyMatches() && await value("SELECT to_regclass('fixture_private.partial') AS value") === null,
  "A migração sintética inválida não foi rejeitada atomicamente.");
  unlinkSync(join(path, invalidSynthetic));

  const probeMigration = makeMigration("restricted_fixture", `
    SET LOCAL ROLE ensinamath_owner;
    CREATE FUNCTION challenge_access.migration_probe() RETURNS text LANGUAGE sql AS
      'SELECT session_user::text || '':'' || current_user::text';
    DO $probe$ BEGIN
      IF challenge_access.migration_probe() <> 'ensinamath_migrator:ensinamath_owner'
        OR has_function_privilege('public', 'challenge_access.migration_probe()', 'EXECUTE')
        OR (SELECT proowner FROM pg_proc WHERE oid = 'challenge_access.migration_probe()'::regprocedure)
          <> 'ensinamath_owner'::regrole THEN
        RAISE EXCEPTION 'Unexpected migration identity';
      END IF;
    END $probe$;
    ALTER FUNCTION challenge_access.migration_probe() IMMUTABLE;
    DROP FUNCTION challenge_access.migration_probe();
    RESET ROLE;
  `);
  const restrictedPlan = await target(["db", "push", "--skip-vault", "--dry-run"], "dry-run como migrador", restricted);
  requireLocal(restrictedPlan.includes(probeMigration) && await historyMatches(), "Dry-run restrito alterou o histórico ou omitiu a migração.");
  await target(["db", "push", "--skip-vault"], "db push como migrador", restricted);
  const restrictedHistory = [...files, probeMigration].sort();
  assert.deepEqual(await history(), restrictedHistory);
  const appliedHistory = await historyRows(admin);
  await target(["db", "push", "--skip-vault"], "reexecução como migrador", restricted);
  assert.deepEqual(await historyRows(admin), appliedHistory);

  const invalid = makeMigration("invalid_fixture", `
    SET LOCAL ROLE ensinamath_owner;
    CREATE FUNCTION challenge_access.partial() RETURNS integer LANGUAGE sql AS 'SELECT 1';
    SELECT 1 / 0;
    RESET ROLE;
  `);
  await assertTarget();
  const rejected = cli(["db", "push", "--skip-vault", restricted]);
  requireLocal(rejected.status > 0 && /22012|division by zero/i.test(rejected.stdout + rejected.stderr) &&
    (await history()).join() === restrictedHistory.join() &&
    await value("SELECT to_regprocedure('challenge_access.partial()') AS value") === null,
  "A migração inválida não foi rejeitada atomicamente.");
  unlinkSync(join(path, invalid));
  console.log(`Migrações verificadas em ordem: ${files.join(", ")}.`);
  console.log("CLI restrita: dry-run, DDL como owner, histórico, reexecução e rejeição atômica verificados.");

  await assertTarget();
  requireLocal(await value("SELECT default_version AS value FROM pg_available_extensions WHERE name = 'pgtap'"),
    "A extensão pgTAP não está disponível na imagem.");
  await admin.query("CREATE SCHEMA tap; CREATE EXTENSION pgtap WITH SCHEMA tap");
  const tapVersion = await value("SELECT extversion AS value FROM pg_extension WHERE extname = 'pgtap'");
  requireLocal(/^\d+(?:\.\d+)+$/.test(tapVersion), "Versão pgTAP inesperada.");
  const suite = readFileSync(join(import.meta.dirname, "suite.sql"), "utf8");
  mkdirSync(join(workdir, "supabase", "tests"));
  const suitePath = join(workdir, "supabase", "tests", "integration.sql");
  writeFileSync(suitePath, suite, { flag: "wx" });
  // Windows CLI uses a Docker pg_prove runner. Probe selection with Docker inaccessible to prevent external pulls.
  const probe = cli(["test", "db", suitePath, remote], { DOCKER_HOST: `npipe:////./pipe/${run.project}` });
  requireLocal(probe.status > 0 && /docker|pg_prove|container/i.test(probe.stdout + probe.stderr),
    "O teste de seleção do executor Supabase não apresentou a limitação Docker esperada.");
  console.log("CLI test db reconheceu o destino explícito e exigiu o executor Docker no Windows.");
  const psql = (sql) => {
    const report = docker(["exec", "-i", id, "sh", "-c", 'psql "$@" 2>&1\nprintf "\\npsql-exit=%s\\n" "$?"', "psql",
      "-XAtw", "-h", "127.0.0.1", "-p", "5432", "-U", run.roles.bootstrap, "-d", run.database,
      "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose"], sql);
    const trailer = /\r?\npsql-exit=(\d+)$/.exec(report);
    requireLocal(trailer, "O executor não confirmou a saída do psql.");
    return { status: Number(trailer[1]), output: report.slice(0, trailer.index).trimEnd() };
  };
  const failingTap = psql(`BEGIN; SET LOCAL search_path = tap, pg_catalog; SELECT plan(1);
    SELECT ok(false, 'controle'); SELECT * FROM finish(); ROLLBACK;
    \\echo ensinamath-pgtap-complete`);
  requireLocal(failingTap.status === 0 && /^not ok 1 - controle/m.test(failingTap.output),
    "O controle negativo não produziu a falha esperada.");
  try {
    verifyTap(failingTap.output, 1);
    requireLocal(false, "A saída de falha do pgTAP foi aceita.");
  } catch (error) {
    if (error.message !== "A execução pgTAP falhou ou produziu um plano incompleto.") throw error;
  }
  await assertTarget();
  const sqlError = psql("SELECT 1 / 0;");
  requireLocal(sqlError.status === 3 && /\b22012\b/.test(sqlError.output),
    "O executor psql não rejeitou o erro SQL esperado.");
  const timedOut = psql("SET statement_timeout = '100ms'; SELECT pg_sleep(2);");
  requireLocal(timedOut.status === 3 && /\b57014\b/.test(timedOut.output),
    "O executor psql não rejeitou o cancelamento por timeout.");
  const editorialFixtures = "BEGIN;\n" + readFileSync(join(import.meta.dirname, "editorial-fixtures.sql"), "utf8");
  for (const [label, sql, count] of [
    ["infraestrutura", suite, 12],
    ["schema do banco de questões", readFileSync(join(suitesPath, "question-bank.sql"), "utf8"), 171],
    ["integridade editorial", editorialFixtures +
      readFileSync(join(suitesPath, "question-editorial.sql"), "utf8"), 105],
    ["vigência do calendário", editorialFixtures +
      readFileSync(join(suitesPath, "question-calendar-publication.sql"), "utf8"), 10],
    ["auditoria editorial", editorialFixtures + readFileSync(join(suitesPath, "question-audit.sql"), "utf8"), 43],
    ["taxonomia", editorialFixtures + readFileSync(join(import.meta.dirname, "taxonomy-fixtures.sql"), "utf8") +
      readFileSync(join(suitesPath, "question-taxonomy.sql"), "utf8"), 41],
  ]) {
    await assertTarget();
    const { status, output } = psql(sql);
    requireLocal(status === 0, `Erro SQL na suíte ${label} (psql ${status}).\n${output.split(/\r?\n/)
      .filter((line) => /^(ERROR|FATAL|LINE \d+):|^\s+\^/.test(line)).join("\n")}`);
    try {
      verifyTap(output, count);
    } catch (error) {
      console.error(output.split(/\r?\n/).filter((line) => /^(not ok |#)/.test(line)).join("\n"));
      throw error;
    }
    console.log(`pgTAP ${tapVersion} · ${label}: ${count} asserções aprovadas.`);
  }
  console.log("Controles negativos de erro SQL, timeout e falha TAP rejeitados.");
}
