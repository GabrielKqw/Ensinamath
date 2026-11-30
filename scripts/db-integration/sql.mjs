import { mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { requireLocal } from "../check-local-db-network.mjs";

export const tapAssertions = 12;

export function verifyTap(output, planned) {
  const lines = output.split(/\r?\n/);
  const assertions = lines.filter((line) => /^(?:not )?ok\b/.test(line));
  requireLocal(lines.filter((line) => /^1\.\./.test(line)).join() === `1..${planned}` &&
    assertions.length === planned && assertions.every((line, index) =>
      line.startsWith(`ok ${index + 1} - `)) &&
    !lines.some((line) => /^(Bail out!|# Looks like)/i.test(line)),
  "A execução pgTAP falhou ou produziu um plano incompleto.");
}

export async function testMigrationsAndTap({ run, admin, workdir, cli, assertTarget, docker, id }) {
  const invoke = (args, label) => {
    const result = cli(args);
    requireLocal(result.status === 0, `Supabase CLI falhou em ${label} (saída ${result.status ?? "indisponível"}).`);
    return result.stdout + result.stderr;
  };
  requireLocal(invoke(["--version"], "versão").trim() === "3.4.0", "Use a Supabase CLI local 3.4.0.");
  const remote = `--remote=${run.urls.admin}`;
  const target = async (args, label) => {
    await assertTarget();
    return invoke([...args, remote], label);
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
  const history = async () => (await admin.query("SELECT version FROM supabase_migrations.schema_migrations ORDER BY version"))
    .rows.map(({ version }) => version);
  const schemaFile = makeMigration("integration_fixture", readFileSync(join(import.meta.dirname, "fixtures.sql"), "utf8"));
  const version = schemaFile.split("_")[0];
  const initial = await target(["migration", "list"], "migration list inicial");
  const versionOccurrences = (line) => line.match(new RegExp(`\\b${version}\\b`, "g"))?.length ?? 0;
  requireLocal(initial.split(/\r?\n/).some((line) => versionOccurrences(line) === 1),
    "A CLI não exibiu a migração pendente na listagem inicial.");
  const dryRun = await target(["db", "push", "--skip-vault", "--dry-run"], "db push --dry-run");
  requireLocal(dryRun.includes(schemaFile) &&
    await value("SELECT to_regclass('fixture_public.presentation') AS value") === null,
  "O dry-run não apresentou corretamente a migração pendente.");
  await target(["db", "push", "--skip-vault"], "db push");
  requireLocal((await history()).join() === version &&
    await value("SELECT count(*)::int AS value FROM fixture_public.presentation") === 1,
  "O histórico ou os dados da migração aplicada divergem.");
  const applied = await target(["migration", "list"], "migration list após aplicação");
  requireLocal(applied.split(/\r?\n/).some((line) => versionOccurrences(line) >= 2),
    "A CLI não exibiu a versão local e a aplicada.");
  await target(["db", "push", "--skip-vault"], "db push sem pendências");
  await target(["migration", "up"], "migration up sem pendências");
  requireLocal((await history()).join() === version, "A reaplicação modificou o histórico.");

  const invalid = makeMigration("invalid_fixture",
    "CREATE TABLE fixture_private.partial (id int PRIMARY KEY);\nINSERT INTO fixture_private.partial VALUES (1), (1);\n");
  await assertTarget();
  const rejected = cli(["db", "push", "--skip-vault", remote]);
  requireLocal(rejected.status > 0 && /23505|duplicate key/i.test(rejected.stdout + rejected.stderr) &&
    (await history()).join() === version && await value("SELECT to_regclass('fixture_private.partial') AS value") === null,
  "A migração inválida não foi rejeitada atomicamente.");
  unlinkSync(join(path, invalid));
  console.log("Migrações verificadas (new, list, dry-run, push, reexecução, up e falha atômica).");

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
  const psql = (sql) => docker(["exec", "-i", id, "psql", "-XAtw", "-h", "127.0.0.1", "-p", "5432",
    "-U", run.roles.bootstrap, "-d", run.database, "-v", "ON_ERROR_STOP=1"], sql);
  const failingTap = psql("BEGIN; SET LOCAL search_path = tap, pg_catalog; SELECT plan(1); SELECT ok(false, 'controle'); SELECT * FROM finish(); ROLLBACK;");
  requireLocal(/^not ok 1 - controle/m.test(failingTap), "O controle negativo não produziu a falha esperada.");
  try {
    verifyTap(failingTap, 1);
    requireLocal(false, "A saída de falha do pgTAP foi aceita.");
  } catch (error) {
    if (error.message !== "A execução pgTAP falhou ou produziu um plano incompleto.") throw error;
  }
  await assertTarget();
  verifyTap(psql(suite), tapAssertions);
  console.log(`pgTAP ${tapVersion}: ${tapAssertions} asserções aprovadas e controle negativo rejeitado.`);
}
