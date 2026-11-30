import "server-only";

import { Pool, type QueryResultRow } from "pg";
import { readDatabaseConfig, type DatabasePurpose } from "./config.ts";
import { DatabaseError } from "./errors.ts";
import { createDatabasePools } from "./pools.ts";
import { runTransaction, type DatabaseQuery } from "./transaction.ts";

const runtime = globalThis as typeof globalThis & {
  ensinamathDatabasePools?: ReturnType<typeof createDatabasePools<Pool>>;
};

const pools = runtime.ensinamathDatabasePools ??= createDatabasePools(
  () => readDatabaseConfig(process.env),
  (options) => new Pool(options),
  (error) => console.error(error.message),
);

export async function queryDatabase<Row extends QueryResultRow>(
  purpose: DatabasePurpose,
  text: string,
  values?: unknown[],
) {
  const pool = pools.get(purpose);
  try {
    return await pool.query<Row>(text, values);
  } catch {
    throw new DatabaseError("query");
  }
}

export async function withDatabaseTransaction<Result>(purpose: DatabasePurpose, work: (query: DatabaseQuery) => Promise<Result>) {
  return runTransaction(pools.get(purpose), work);
}

export function closeDatabasePools() {
  return pools.close();
}
