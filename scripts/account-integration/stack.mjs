import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { Client } from "pg";

export const site = "http://127.0.0.1:3116";
export const api = "http://127.0.0.1:55431";
export const mailbox = "http://127.0.0.1:55434";
const persistentCluster = "7713820720946737181";

function token(secret, role) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const body = encode({ alg: "HS256", typ: "JWT" }) + "." + encode({
    role, iss: "supabase-demo", exp: Math.floor(Date.now() / 1000) + 86400,
  });
  return body + "." + createHmac("sha256", secret).update(body).digest("base64url");
}

async function ready(check) {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      const result = await check();
      if (result) return result;
    } catch {
      // The service may still be starting.
    }
    await wait(500);
  }
  throw new Error("O serviço isolado não iniciou no tempo previsto.");
}

export async function createStack({ storage = false } = {}) {
  const dir = mkdtempSync(join(process.cwd(), ".account-test-"));
  const project = "ensinamath-auth-test-" + randomBytes(8).toString("hex");
  const password = randomBytes(24).toString("hex");
  const jwt = randomBytes(32).toString("hex");
  const publicKey = token(jwt, "anon");
  const adminKey = token(jwt, "service_role");
  const reader = randomBytes(24).toString("hex");
  const grader = randomBytes(24).toString("hex");
  const dbUrl = (role, pass, host = "127.0.0.1:55432") => `postgresql://${role}:${pass}@${host}/postgres`;
  writeFileSync(join(dir, "nginx.conf"), `server {
    listen 8000;
    access_log off;
    location /auth/v1/ { proxy_pass http://auth:9999/; }
    location /rest/v1/ { proxy_pass http://rest:3000/; }
    ${storage ? "location /storage/v1/ { proxy_pass http://storage:5000/; }" : ""}
    location /templates/ { alias /templates/; }
  }`);
  for (const [file, type, label] of [["confirmation", "email", "Confirmar e-mail"], ["recovery", "recovery", "Redefinir senha"]]) {
    writeFileSync(join(dir, file + ".html"), `<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=${type}">${label}</a>`);
  }
  writeFileSync(join(dir, "compose.json"), JSON.stringify({
    name: project,
    services: {
      db: {
        image: "public.ecr.aws/supabase/postgres:17.12.0.002@sha256:0b64586fb84124b9070525a6528616594a1aa84a75d84cd4c3d43acc8de3ba92",
        environment: { POSTGRES_PASSWORD: password, PGPASSWORD: password, PGDATABASE: "postgres", PGPORT: 5432 },
        ports: ["127.0.0.1:55432:5432"], volumes: ["db:/var/lib/postgresql/data"],
      },
      auth: {
        image: "supabase/gotrue:v2.199.0",
        environment: {
          GOTRUE_API_HOST: "0.0.0.0", GOTRUE_API_PORT: 9999, API_EXTERNAL_URL: api + "/auth/v1",
          GOTRUE_DB_DRIVER: "postgres", GOTRUE_DB_DATABASE_URL: dbUrl("supabase_auth_admin", password, "db:5432"),
          GOTRUE_SITE_URL: site, GOTRUE_JWT_SECRET: jwt, GOTRUE_JWT_EXP: 20, GOTRUE_JWT_ADMIN_ROLES: "service_role",
          GOTRUE_JWT_AUD: "authenticated", GOTRUE_JWT_DEFAULT_GROUP_NAME: "authenticated",
          GOTRUE_EXTERNAL_EMAIL_ENABLED: "true", GOTRUE_MAILER_AUTOCONFIRM: "false", GOTRUE_PASSWORD_MIN_LENGTH: 8,
          GOTRUE_SMTP_HOST: "mail", GOTRUE_SMTP_PORT: 1025, GOTRUE_SMTP_ADMIN_EMAIL: "conta@ensinamath.test",
          GOTRUE_SMTP_MAX_FREQUENCY: "1s", GOTRUE_RATE_LIMIT_EMAIL_SENT: 120, GOTRUE_LOG_LEVEL: "error",
          GOTRUE_MAILER_TEMPLATES_CONFIRMATION: "http://gateway:8000/templates/confirmation.html",
          GOTRUE_MAILER_TEMPLATES_RECOVERY: "http://gateway:8000/templates/recovery.html",
        },
      },
      rest: {
        image: "postgrest/postgrest:v14.18",
        environment: { PGRST_DB_URI: dbUrl("authenticator", password, "db:5432"), PGRST_DB_SCHEMAS: "public",
          PGRST_DB_ANON_ROLE: "anon", PGRST_JWT_SECRET: jwt },
      },
      ...(storage ? { storage: {
        image: "supabase/storage-api:v1.98.7",
        environment: {
          ANON_KEY: publicKey, SERVICE_KEY: adminKey, AUTH_JWT_SECRET: jwt,
          DATABASE_URL: dbUrl("supabase_storage_admin", password, "db:5432"),
          STORAGE_PUBLIC_URL: api, STORAGE_BACKEND: "file", GLOBAL_S3_BUCKET: "local",
          FILE_STORAGE_BACKEND_PATH: "/tmp/storage", FILE_SIZE_LIMIT: 1048576,
          TENANT_ID: project, REGION: "local", ENABLE_IMAGE_TRANSFORMATION: "false",
        },
      } } : {}),
      mail: { image: "axllent/mailpit:v1.27.8", ports: ["127.0.0.1:55434:8025"] },
      gateway: {
        image: "nginx:1.29-alpine", ports: ["127.0.0.1:55431:8000"],
        volumes: ["./nginx.conf:/etc/nginx/conf.d/default.conf:ro",
          "./confirmation.html:/templates/confirmation.html:ro", "./recovery.html:/templates/recovery.html:ro"],
      },
    },
    volumes: { db: {} },
  }));
  const compose = (...args) => {
    const result = spawnSync("docker", ["--context", "desktop-linux", "compose", "-p", project, "-f", join(dir, "compose.json"), ...args],
      { encoding: "utf8", windowsHide: true, timeout: 90_000 });
    assert.equal(result.status, 0, "A operação Docker falhou no projeto isolado: " + args.join(" "));
    return result.stdout.trim();
  };
  const admin = new Client({ connectionString: dbUrl("supabase_admin", password), connectionTimeoutMillis: 2000 });
  const close = async () => {
    await admin.end();
    compose("down", "--volumes");
    for (const name of ["compose.json", "nginx.conf", "confirmation.html", "recovery.html"]) unlinkSync(join(dir, name));
    rmdirSync(dir);
  };
  const sql = (file) => readFileSync(file, "utf8");
  try {
    compose("up", "-d", "--pull", "never", "db");
    const container = compose("ps", "-q", "db");
    const inspection = JSON.parse(spawnSync("docker", ["--context", "desktop-linux", "inspect", container], { encoding: "utf8" }).stdout)[0];
    assert.deepEqual(inspection.HostConfig.PortBindings["5432/tcp"], [{ HostIp: "127.0.0.1", HostPort: "55432" }]);
    assert.deepEqual(inspection.Mounts.map(({ Name }) => Name), [project + "_db"]);
    await ready(async () => {
      const probe = new Client({ connectionString: dbUrl("supabase_admin", password), connectionTimeoutMillis: 1000 });
      try {
        await probe.connect();
        const { rows: [row] } = await probe.query(
          "SELECT system_identifier::text AS id, current_database() AS db, current_user AS role FROM pg_control_system()");
        return row.db === "postgres" && row.role === "supabase_admin" && /^\d+$/.test(row.id) && row.id !== persistentCluster;
      } finally { await probe.end(); }
    });
    console.log("PostgreSQL descartável confirmado em 127.0.0.1:55432, com cluster e volume independentes.");
    await admin.connect();
    await admin.query(`REVOKE ALL ON DATABASE postgres FROM PUBLIC;
      REVOKE ALL ON SCHEMA public FROM PUBLIC;
      GRANT CONNECT ON DATABASE postgres TO authenticator, supabase_auth_admin;
      CREATE SCHEMA IF NOT EXISTS supabase_migrations;
      CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (version text PRIMARY KEY, name text, statements text[]);`);
    await admin.query(sql("supabase/provision-question-bank-roles.sql"));
    await admin.query(sql("supabase/provision-question-ingestion-roles.sql"));
    await admin.query(`ALTER ROLE ensinamath_read PASSWORD '${reader}'; ALTER ROLE ensinamath_grading PASSWORD '${grader}';
      ALTER ROLE supabase_auth_admin PASSWORD '${password}'; ALTER ROLE authenticator PASSWORD '${password}';`);
    if (storage) await admin.query(`GRANT CONNECT ON DATABASE postgres TO supabase_storage_admin;
      ALTER ROLE supabase_storage_admin PASSWORD '${password}';`);
    const migrations = readdirSync("supabase/migrations").filter((name) => name.endsWith(".sql")).sort();
    const migrate = async (name) => {
      assert.match(name, /^\d{14}_[a-z0-9_]+\.sql$/);
      const [version, entry] = [name.slice(0, 14), name.slice(15, -4)];
      try { await admin.query("BEGIN;\n" + sql(join("supabase/migrations", name)) +
        `\nINSERT INTO supabase_migrations.schema_migrations (version, name) VALUES ('${version}', '${entry}'); COMMIT`); }
      catch (error) { throw new Error(`Migração ${name}: ${error.code} ${error.message}`); }
    };
    const authMigration = migrations.indexOf("20261203120000_study_answers.sql");
    assert.ok(authMigration > 0, "Migração de progresso autenticado ausente.");
    for (const name of migrations.slice(0, authMigration)) await migrate(name);
    compose("up", "-d", "--pull", "never");
    try {
      await ready(async () => (await fetch(api + "/auth/v1/health", { signal: AbortSignal.timeout(1500) })).ok);
      if (storage) await ready(async () => (await fetch(api + "/storage/v1/status", { signal: AbortSignal.timeout(1500) })).ok);
    } catch (error) {
      const logs = compose("logs", "--no-color", "--tail", "8", "auth", "gateway", ...(storage ? ["storage"] : []));
      console.error([password, jwt, publicKey, adminKey].reduce((output, secret) => output.replaceAll(secret, "[redigido]"), logs));
      throw error;
    }
    for (const name of migrations.slice(authMigration)) await migrate(name);
    await admin.query("NOTIFY pgrst, 'reload schema'");
    console.log("Auth e captura de e-mail ativos. Migrações curriculares e de progresso aplicadas no descartável.");
    return { admin, close, compose, publicKey, env: {
      DATABASE_RUNTIME: "local", DATABASE_AUTH_TEST: "1", DATABASE_READ_URL: dbUrl("ensinamath_read", reader),
      DATABASE_GRADING_URL: dbUrl("ensinamath_grading", grader), SUPABASE_AUTH_URL: api, ACCOUNTS_ENABLED: "1",
      SUPABASE_AUTH_KEY: publicKey, SUPABASE_AUTH_ADMIN_KEY: adminKey, ACCOUNT_SITE_URL: site,
      ACCOUNT_PROGRESS_SECRET: randomBytes(32).toString("hex"), NEXT_TELEMETRY_DISABLED: "1",
    } };
  } catch (error) {
    await close();
    throw error;
  }
}
