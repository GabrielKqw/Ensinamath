import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";

const container = "ensinamath-managed-test-" + randomBytes(8).toString("hex");
const image = "public.ecr.aws/supabase/postgres:17.12.0.002@sha256:0b64586fb84124b9070525a6528616594a1aa84a75d84cd4c3d43acc8de3ba92";
const database = "ensinamath_managed_test";
const admin = "ensinamath_managed_provisioner";
const paths = new URL("../../supabase/", import.meta.url);
const provision = ["provision-question-bank-roles.sql", "provision-question-ingestion-roles.sql"]
  .map((file) => readFileSync(new URL(file, paths), "utf8"));
const migrations = readdirSync(new URL("migrations/", paths)).filter((file) => file.endsWith(".sql")).sort();

function docker(args, input) {
  return spawnSync("docker", ["--context", "desktop-linux", ...args], {
    input, encoding: "utf8", windowsHide: true, timeout: 60_000,
  });
}

function postgres(sql, db = database) {
  return docker(["exec", "-i", "--user", "postgres", container,
    "psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-U", "supabase_admin", "-d", db], sql);
}

function execute(sql, db) {
  const result = postgres(sql, db);
  assert.equal(result.status, 0, result.error?.message ?? result.stderr);
  return result.stdout.trim();
}

const provisionAsAdmin = `SET SESSION AUTHORIZATION ${admin};\n`;
const migrate = (file) => readFileSync(new URL("migrations/" + file, paths), "utf8") +
  `\nINSERT INTO supabase_migrations.schema_migrations (version, name) VALUES ('${file.slice(0, 14)}', '${file.slice(15, -4)}');`;
const owner = "ensinamath_owner";
const executors = ["ensinamath_editor_exec", "ensinamath_read_exec", "ensinamath_grading_exec"];
const handoffRoles = [owner, ...executors, "ensinamath_migrator"].join(", ");
const acquire = (roles) => `GRANT ${roles} TO CURRENT_USER WITH SET TRUE, INHERIT TRUE, ADMIN FALSE;\n`;
const release = (roles) => `REVOKE ${roles} FROM CURRENT_USER GRANTED BY CURRENT_USER;\n`;

const start = docker(["run", "--detach", "--rm", "--pull", "never", "--network", "none", "--name", container,
  "-e", "POSTGRES_PASSWORD=" + randomBytes(24).toString("hex"), image]);
assert.equal(start.status, 0, start.error?.message ?? start.stderr);
try {
  for (let attempt = 0; ; attempt++) {
    if (postgres("SELECT current_setting('listen_addresses') <> ''", "postgres").stdout?.trim() === "t") break;
    assert.ok(attempt < 60, "O PostgreSQL descartável não iniciou no tempo previsto.");
    await wait(500);
  }
  execute(`CREATE ROLE ${admin} CREATEROLE; CREATE DATABASE ${database} OWNER ${admin};`, "postgres");
  execute(`REVOKE ALL ON DATABASE ${database} FROM PUBLIC;
    REVOKE ALL ON SCHEMA public FROM PUBLIC;`);
  assert.equal(execute(provisionAsAdmin + "SELECT current_user, rolsuper, rolcreaterole FROM pg_roles WHERE rolname = current_user;"),
    `${admin}|f|t`);
  const managedPublicTemp = "SET LOCAL ensinamath.allow_public_temp = 'on';\n";
  execute(`GRANT TEMP ON DATABASE ${database} TO PUBLIC;`);
  for (const [index, sql] of provision.entries()) {
    assert.match(postgres(provisionAsAdmin + sql).stderr, /Incompatible .*administration privileges/);
    execute(provisionAsAdmin + 'BEGIN;\n' + managedPublicTemp + sql + '\nCOMMIT;');
    const login = index === 0 ? 'ensinamath_read' : 'ensinamath_ingest';
    for (const grant of ['TEMP', 'TEMP WITH GRANT OPTION', 'CREATE']) {
      const privilege = grant.split(' ')[0];
      const result = postgres(provisionAsAdmin + 'BEGIN;\n' + managedPublicTemp +
        `GRANT ${privilege} ON DATABASE ${database} TO ${login}${grant.slice(privilege.length)};\n` + sql + '\nCOMMIT;');
      assert.match(result.stderr, /Incompatible .*administration privileges/);
    }
  }
  execute(`REVOKE TEMP ON DATABASE ${database} FROM PUBLIC;`);
  for (const [index, sql] of provision.entries()) {
    execute(provisionAsAdmin + "SET createrole_self_grant = 'set, inherit';\n" + sql);
    execute(provisionAsAdmin + sql);
    const executor = index === 0 ? owner : "ensinamath_ingest_exec";
    execute(provisionAsAdmin + acquire(executor));
    assert.match(postgres(provisionAsAdmin + sql).stderr, /Incompatible .*role membership graph/);
    execute(provisionAsAdmin + release(executor));
  }
  assert.equal(migrations.length, 17);
  assert.equal(migrations[5], "20261130150500_question_bank_ownership.sql");
  assert.equal(migrations[16], "20261203120000_study_answers.sql");
  execute(provisionAsAdmin + `CREATE SCHEMA supabase_migrations;
    CREATE TABLE supabase_migrations.schema_migrations (version text PRIMARY KEY, name text, statements text[]);`);
  for (const file of migrations.slice(0, 5)) execute(provisionAsAdmin + "BEGIN;\n" + migrate(file) + "\nCOMMIT;");
  execute(provisionAsAdmin + "BEGIN;\n" + acquire(handoffRoles) +
    `GRANT CREATE ON DATABASE ${database} TO ${owner};\n` + migrate(migrations[5]) +
    `\nREVOKE CREATE ON DATABASE ${database} FROM ${owner};\n` + release(handoffRoles) + "COMMIT;");
  for (const file of migrations.slice(6, 16)) {
    execute("SET SESSION AUTHORIZATION ensinamath_migrator; BEGIN;\n" + migrate(file) + "\nCOMMIT;");
  }

  execute(`CREATE SCHEMA auth AUTHORIZATION supabase_auth_admin;
    SET ROLE supabase_auth_admin;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS 'SELECT NULL::uuid';
    GRANT USAGE ON SCHEMA auth TO ${admin}, authenticated;`);
  const studyAnswers = provisionAsAdmin + "BEGIN;\n" + acquire(owner) + migrate(migrations[16]) + "\n" + release(owner) + "COMMIT;";
  assert.match(postgres(studyAnswers).stderr, /permission denied for table users/);
  assert.equal(execute("SELECT to_regclass('public.study_answers') IS NULL;"), "t");
  execute(`SET ROLE supabase_auth_admin; GRANT REFERENCES (id) ON auth.users TO ${admin};`);
  execute(studyAnswers);
  execute(`SET ROLE supabase_auth_admin; REVOKE REFERENCES (id) ON auth.users FROM ${admin};`);
  assert.equal(execute("SELECT count(*) FROM supabase_migrations.schema_migrations;"), "17");
  execute(provisionAsAdmin + provision[1]);
  assert.equal(execute(`SELECT NOT EXISTS (SELECT FROM pg_auth_members m
      JOIN pg_roles r ON r.oid = m.roleid WHERE m.member = '${admin}'::regrole
        AND left(r.rolname, 11) = 'ensinamath_' AND (m.set_option OR m.inherit_option))
      AND NOT has_database_privilege('${owner}', current_database(), 'CREATE')
      AND NOT has_column_privilege('${admin}', 'auth.users', 'id', 'REFERENCES');`), "t");
  assert.equal(execute(`SELECT relrowsecurity
      AND has_table_privilege('authenticated', oid, 'SELECT')
      AND NOT has_table_privilege('authenticated', oid, 'INSERT,UPDATE,DELETE')
      AND NOT has_table_privilege('anon', oid, 'SELECT,INSERT,UPDATE,DELETE')
      FROM pg_class WHERE oid = 'public.study_answers'::regclass;`), "t");
  console.log("As 17 migrações foram aplicadas com permissões de administração delegadas no PostgreSQL 17.");
} finally {
  const removed = docker(["rm", "--force", "--volumes", container]);
  assert.equal(removed.status, 0, removed.error?.message ?? removed.stderr);
}
