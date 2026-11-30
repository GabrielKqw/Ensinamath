import type { Pool, PoolConfig } from "pg";
import type { readDatabaseConfig, DatabasePurpose } from "./config.ts";
import { DatabaseError } from "./errors.ts";

export function createDatabasePools<DatabasePool extends Pick<Pool, "on" | "end">>(
  getConfiguration: () => ReturnType<typeof readDatabaseConfig>,
  createPool: (options: PoolConfig) => DatabasePool,
  reportError: (error: DatabaseError) => void,
) {
  let configurations: ReturnType<typeof readDatabaseConfig> | undefined;
  const active: Partial<Record<DatabasePurpose, DatabasePool>> = {};
  let closing: Promise<void> | undefined;

  function get(purpose: DatabasePurpose): DatabasePool {
    if (purpose !== "read" && purpose !== "grading") {
      throw new DatabaseError("configuration", "Finalidade do pool PostgreSQL inválida.");
    }
    if (closing) throw new DatabaseError("closing");
    const existing = active[purpose];
    if (existing) return existing;

    configurations ??= getConfiguration();
    const pool = createPool({
      ...configurations[purpose],
      application_name: `ensinamath-${purpose}`,
      max: 2,
      connectionTimeoutMillis: 3_000,
      idleTimeoutMillis: 10_000,
    });
    pool.on("error", () => reportError(new DatabaseError("idle_connection")));
    active[purpose] = pool;
    return pool;
  }

  function close(): Promise<void> {
    if (closing) return closing;
    const pools = Object.values(active);
    closing = Promise.allSettled(pools.map(async (pool) => pool.end())).then((results) => {
      if (results.some(({ status }) => status === "rejected")) throw new DatabaseError("shutdown");
      delete active.read;
      delete active.grading;
      configurations = undefined;
      closing = undefined;
    });
    return closing;
  }

  return { get, close };
}
