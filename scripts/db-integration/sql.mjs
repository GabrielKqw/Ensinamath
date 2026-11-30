import { copyFileSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { requireLocal } from "../check-local-db-network.mjs";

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
  const history = async () => await value("SELECT to_regclass('supabase_migrations.schema_migrations') AS value")
    ? (await admin.query("SELECT version || '_' || name || '.sql' AS file FROM supabase_migrations.schema_migrations ORDER BY version"))
      .rows.map(({ file }) => file)
    : [];
  const definitive = readdirSync(migrationsPath).filter((file) => file.endsWith(".sql")).sort();
  requireLocal(definitive.length > 0 && definitive.every((file) => /^\d{14}_[a-z0-9_]+\.sql$/.test(file)),
    "Os arquivos de migração definitivos estão ausentes ou têm nomes inválidos.");
  const fixture = makeMigration("integration_fixture", readFileSync(join(import.meta.dirname, "fixtures.sql"), "utf8"));
  const files = [...definitive, fixture].sort();
  const versions = files.map((file) => file.slice(0, 14));
  requireLocal(new Set(versions).size === files.length, "As versões de migração precisam ser distintas.");
  for (const file of definitive) copyFileSync(join(migrationsPath, file), join(path, file));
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
  await target(["db", "push", "--skip-vault"], "db push");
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

  const invalid = makeMigration("invalid_fixture",
    "CREATE TABLE fixture_private.partial (id int PRIMARY KEY);\nINSERT INTO fixture_private.partial VALUES (1), (1);\n");
  await assertTarget();
  const rejected = cli(["db", "push", "--skip-vault", remote]);
  requireLocal(rejected.status > 0 && /23505|duplicate key/i.test(rejected.stdout + rejected.stderr) &&
    await historyMatches() && await value("SELECT to_regclass('fixture_private.partial') AS value") === null,
  "A migração inválida não foi rejeitada atomicamente.");
  unlinkSync(join(path, invalid));
  console.log(`Migrações verificadas em ordem: ${files.join(", ")}.`);
  console.log("Histórico, dry-run, reexecução e rejeição atômica verificados.");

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
    ["schema do banco de questões", readFileSync(join(suitesPath, "question-bank.sql"), "utf8"), 157],
    ["integridade editorial", editorialFixtures +
      readFileSync(join(suitesPath, "question-editorial.sql"), "utf8"), 105],
    ["auditoria editorial", editorialFixtures + readFileSync(join(suitesPath, "question-audit.sql"), "utf8"), 36],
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
