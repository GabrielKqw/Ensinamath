import type { Pool, PoolClient, QueryResult, QueryResultRow } from "pg";
import { DatabaseError } from "./errors.ts";

export type DatabaseQuery = <Row extends QueryResultRow>(text: string, values?: unknown[]) => Promise<QueryResult<Row>>;

async function executeQuery<Row extends QueryResultRow>(
  client: PoolClient,
  text: string,
  values?: unknown[],
  failure: DatabaseError["code"] = "query",
) {
  try {
    return await client.query<Row>(text, values);
  } catch {
    throw new DatabaseError(failure);
  }
}

export async function runTransaction<Result>(
  pool: Pick<Pool, "connect">,
  work: (query: DatabaseQuery) => Promise<Result>,
): Promise<Result> {
  let client: PoolClient;
  try {
    client = await pool.connect();
  } catch {
    throw new DatabaseError("connection");
  }

  let begun = false;
  let discard = true;
  let connectionFailed = false;
  const markConnectionFailed = () => { connectionFailed = true; };
  client.on("error", markConnectionFailed);
  try {
    await executeQuery(client, "BEGIN", undefined, "transaction_begin");
    begun = true;
    discard = false;
    if (connectionFailed) throw new DatabaseError("connection");

    let queryOpen = true;
    const query: DatabaseQuery = async (text, values) => {
      if (!queryOpen) throw new DatabaseError("transaction_closed");
      if (connectionFailed) throw new DatabaseError("connection");
      return executeQuery(client, text, values);
    };
    let result: Result;
    try {
      result = await work(query);
    } finally {
      queryOpen = false;
    }

    if (connectionFailed) throw new DatabaseError("connection");
    discard = true;
    const { command } = await executeQuery(client, "COMMIT", undefined, "transaction_commit");
    begun = false;
    discard = command !== "COMMIT" && command !== "ROLLBACK";
    if (command !== "COMMIT") {
      throw new DatabaseError(command === "ROLLBACK" ? "transaction_rolled_back" : "transaction_commit");
    }
    return result;
  } catch (error) {
    if (begun) {
      try {
        const { command } = await client.query("ROLLBACK");
        discard ||= command !== "ROLLBACK";
      } catch {
        discard = true;
      }
    }
    throw error;
  } finally {
    client.removeListener("error", markConnectionFailed);
    client.release(discard || connectionFailed);
  }
}
