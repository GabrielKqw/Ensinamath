import { Client } from "pg";
import { localConnectionOptions } from "../../src/lib/database/config.ts";
import type { ImportDraft } from "./batch.mts";
import { IngestionError } from "./contracts.mts";

const user = "ensinamath_ingest";
const invalidDestination = () => Object.assign(new Error("invalid_destination"), { code: "invalid_destination" });

export async function openLocalImporter({ database, cluster, password }: {
  database: string;
  cluster: string;
  password: string;
}): Promise<{ importDraft: ImportDraft; close: () => Promise<void> }> {
  if (!/^integration_[a-f0-9]{24}(?:_upgrade)?$/.test(database) || database.trim() !== database ||
      !/^[0-9]{1,20}$/.test(cluster) || cluster.trim() !== cluster ||
      !/^[a-f0-9]{64}$/.test(password) || password.length !== 64) {
    throw invalidDestination();
  }
  const client = new Client({
    ...localConnectionOptions({ host: "127.0.0.1", port: 54323, database }, user, password),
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
