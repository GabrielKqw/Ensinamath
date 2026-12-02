import { Client } from "pg";
import { localConnectionOptions } from "../../src/lib/database/config.ts";
import type { ImportDraft } from "./batch.mts";
import { IngestionError } from "./contracts.mts";

const user = "ensinamath_ingest";
const invalidDestination = () => Object.assign(new Error("invalid_destination"), { code: "invalid_destination" });
const disposableDatabase = /^integration_[a-f0-9]{24}(?:_upgrade|_rehearsal)?$/;

export type ImportSession = { importDraft: ImportDraft; close: () => Promise<void> };
export type AuthorizedTarget = {
  host: "127.0.0.1";
  port: 54322 | 54323;
  database: string;
  cluster: string;
  role: "ensinamath_ingest";
};

export async function openLocalImporter({ database, cluster, password }: {
  database: string; cluster: string; password: string;
}): Promise<ImportSession> {
  if (!isDisposable(database)) throw invalidDestination();
  return openImportSession({ host: "127.0.0.1", port: 54323, database, cluster, role: user }, password, false);
}

function isDisposable(database: string) {
  return disposableDatabase.test(database) && database.trim() === database;
}

export function openAuthorizedImporter(target: AuthorizedTarget, password: string): Promise<ImportSession> {
  return openImportSession(target, password, true);
}

async function openImportSession({ host, port, database, cluster, role }: AuthorizedTarget,
  password: string, verifyPrivileges: boolean): Promise<ImportSession> {
  if (host !== "127.0.0.1" || role !== user ||
      !((port === 54322 && database === "postgres") || (port === 54323 && isDisposable(database))) ||
      !/^[0-9]{1,20}$/.test(cluster) || cluster.trim() !== cluster ||
      !/^[a-f0-9]{64}$/.test(password) || password.length !== 64) {
    throw invalidDestination();
  }
  const client = new Client({
    ...localConnectionOptions({ host, port, database }, user, password),
    // Route selection is explicit. In particular, do not accept PGOPTIONS or SSL defaults.
    options: "-c client_encoding=UTF8 -c default_transaction_read_only=on -c search_path=pg_catalog,pg_temp",
    application_name: "ensinamath-ingestion",
    connectionTimeoutMillis: 5000,
    statement_timeout: 25000,
    query_timeout: 30000,
    keepAlive: true,
  });
  client.on("error", () => {});
  try {
    await client.connect();
    const { rows: [proof] } = await client.query(`
      SELECT system_identifier::text AS cluster, current_database() AS db, session_user AS login,
        current_user AS role, inet_server_port() AS port,
        current_setting('transaction_read_only') AS readonly
      FROM pg_catalog.pg_control_system()
    `);
    if (proof?.cluster !== cluster || proof.db !== database || proof.login !== user || proof.role !== user ||
        proof.port !== 5432 || proof.readonly !== "on") throw invalidDestination();
    if (verifyPrivileges) {
      const { rows: [access] } = await client.query(`
        SELECT NOT (r.rolsuper OR r.rolinherit OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication)
          AND NOT EXISTS (SELECT FROM pg_auth_members m WHERE m.member = r.oid)
          AND NOT has_database_privilege(current_database(), 'CREATE,TEMP')
          AND NOT EXISTS (SELECT FROM pg_namespace n WHERE has_schema_privilege(n.oid, 'CREATE'))
          AND NOT EXISTS (
            SELECT FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f') AND n.nspname NOT IN ('pg_catalog', 'information_schema')
              AND (has_table_privilege(c.oid, 'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER')
                OR has_any_column_privilege(c.oid, 'INSERT,UPDATE'))
          )
          AND has_function_privilege('question_editorial.import_draft(jsonb,text)', 'EXECUTE')
          AND NOT EXISTS (
            SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE (n.nspname, p.proname) IN (
              ('question_editorial', 'approve_version'), ('challenge_admin', 'publish_challenge')
            ) AND has_function_privilege(p.oid, 'EXECUTE')
          ) AS ok
        FROM pg_roles r WHERE r.rolname = current_user
      `);
      if (!access?.ok) throw invalidDestination();
    }
    await client.query("SET default_transaction_isolation = 'read committed'; SET default_transaction_read_only = off");
  } catch {
    await client.end().catch(() => {});
    throw invalidDestination();
  }

  return {
    async importDraft(payload, batchId, key) {
      try {
        const { rows } = await client.query<{ result: "inserted" | "reused"; question_id: string; version_id: string }>(
          "SELECT result, question_id, version_id FROM question_editorial.import_draft($1::jsonb, $2::text)",
          [payload, batchId],
        );
        const [row] = rows;
        if (rows.length !== 1 || row.question_id !== key || !["inserted", "reused"].includes(row.result)) {
          throw new IngestionError("database_error");
        }
        return { result: row.result, questionId: row.question_id, versionId: row.version_id };
      } catch (error) {
        if (error instanceof Error && "code" in error && error.code === "23514" && error.message === "import_conflict") {
          throw new IngestionError("import_conflict");
        }
        throw new IngestionError("database_error");
      }
    },
    close: () => client.end(),
  };
}
