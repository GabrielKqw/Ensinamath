import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { rootCertificates } from "node:tls";
import { Client } from "pg";
import { readDatabaseConfig } from "../src/lib/database/config.ts";
import { createDatabasePools } from "../src/lib/database/pools.ts";
import { runTransaction } from "../src/lib/database/transaction.ts";

const target = "127.0.0.1:54322/postgres";
const readUrl = `postgresql://ensinamath_read:read%40fixture@${target}`;
const gradingUrl = `postgres://ensinamath_grading:grading-fixture@${target}`;
const valid = { DATABASE_READ_URL: readUrl, DATABASE_GRADING_URL: gradingUrl };
const projectRef = "abcdefghijklmnopqrst";
const pooler = "aws-0-sa-east-1.pooler.supabase.com:6543/postgres";
const managed = {
  DATABASE_RUNTIME: "supabase",
  SUPABASE_DB_PROJECT_REF: projectRef,
  DATABASE_TLS_CA_PEM: rootCertificates[0],
  DATABASE_READ_URL: `postgresql://ensinamath_read.${projectRef}:read%40fixture@${pooler}`,
  DATABASE_GRADING_URL: `postgresql://ensinamath_grading.${projectRef}:grading-fixture@${pooler}`,
};

test("uses the shared Supavisor transaction endpoint with explicit TLS for each restricted role", () => {
  const config = readDatabaseConfig(managed);
  const pools = createDatabasePools(() => config, (options) => Object.assign(new EventEmitter(), options));
  for (const purpose of ["read", "grading"]) {
    const options = pools.get(purpose);
    const client = new Client(options);
    assert.equal(options.max, 1);
    assert.equal(options.idleTimeoutMillis, 5_000);
    assert.equal(client.host, pooler.split(":")[0]);
    assert.equal(client.port, 6543);
    assert.equal(client.connectionParameters.connect_timeout, 3);
    assert.equal(client.sslNegotiation, "postgres");
    assert.equal(client.ssl.rejectUnauthorized, true);
    assert.equal(client.ssl.ca, managed.DATABASE_TLS_CA_PEM);
    assert.deepEqual(client.getStartupConf(), {
      user: `ensinamath_${purpose}.${projectRef}`, database: "postgres",
      application_name: `ensinamath-${purpose}`,
    });
    assert.equal(Object.hasOwn(options, "connectionString"), false);
  }
});

test("fails closed on ambiguous managed runtime, routing, roles, and TLS inputs", () => {
  for (const invalid of [
    { DATABASE_RUNTIME: undefined }, { DATABASE_RUNTIME: "production" },
    { SUPABASE_DB_PROJECT_REF: "another" },
    { SUPABASE_DB_PROJECT_REF: "abcdefghijklmnopqrs0" },
    { DATABASE_TLS_CA_PEM: undefined }, { DATABASE_TLS_CA_PEM: "malformed-secret" },
    { DATABASE_LOCAL_TEST_ID: "1234567890abcdef12345678" }, { DATABASE_AUTH_TEST: "1" },
    { PGOPTIONS: "-c role=postgres" }, { PGREPLICATION: "database" },
    { DATABASE_READ_URL: readUrl },
    { DATABASE_READ_URL: managed.DATABASE_READ_URL.replace(pooler, "untrusted.invalid:6543/postgres") },
    { DATABASE_READ_URL: managed.DATABASE_READ_URL.replace(pooler, "aws-1-sa-east-1.pooler.supabase.com:6543/postgres") },
    { DATABASE_READ_URL: managed.DATABASE_READ_URL.replace(":6543", ":5432") },
    { DATABASE_READ_URL: managed.DATABASE_READ_URL.replace("ensinamath_read.", "postgres.") },
    { DATABASE_READ_URL: managed.DATABASE_READ_URL.replace("ensinamath_read.", "ensinamath_read") },
    { DATABASE_READ_URL: managed.DATABASE_READ_URL.replace("read%40fixture", "grading-fixture") },
    ...["?ssl=no-verify", "?sslmode=require", "?sslmode=disable", "?sslrootcert=/tmp/fixture", "#"].map(
      (suffix) => ({ DATABASE_READ_URL: managed.DATABASE_READ_URL + suffix }),
    ),
  ]) {
    assert.throws(() => readDatabaseConfig({ ...managed, ...invalid }), (error) =>
      error.code === "configuration" && error.cause === undefined &&
      !/fixture|postgresql:\/\/|malformed-secret/.test(error.message));
  }
  assert.throws(() => readDatabaseConfig({ ...valid, VERCEL: "1" }), { code: "configuration" });
});

test("pg environment settings cannot turn managed TLS off or alter TLS negotiation", () => {
  const previous = process.env;
  try {
    process.env = { ...previous, ...managed, PGSSLMODE: "disable", PGSSLNEGOTIATION: "direct" };
    const config = readDatabaseConfig(process.env);
    const client = new Client(config.read);
    assert.equal(client.ssl.rejectUnauthorized, true);
    assert.equal(client.sslNegotiation, "postgres");
  } finally {
    process.env = previous;
  }
});

test("decodes both runtime URLs into explicit driver fields", () => {
  const { read, grading } = readDatabaseConfig(valid);
  assert.deepEqual([read.user, read.password, grading.user, grading.password],
    ["ensinamath_read", "read@fixture", "ensinamath_grading", "grading-fixture"]);
  for (const config of [read, grading]) {
    assert.equal(config.host, "127.0.0.1");
    assert.equal(config.port, 54322);
    assert.equal(config.database, "postgres");
    assert.equal(config.ssl, false);
    assert.equal(Object.hasOwn(config, "connectionString"), false);
  }
});

test("rejects missing, blank, malformed and incomplete runtime URLs without echoing values", () => {
  for (const value of [undefined, "", "  ", "not-a-url-secret", "https://fixture.invalid",
    `postgres://${target}`, `postgres://ensinamath_read@${target}`, `postgres://:secret@${target}`,
    `postgres://ensinamath_read:%XX@${target}`, `postgres://ensinamath_read:%00@${target}`,
    `postgres://ensinamath_read:%20@${target}`, `${readUrl}\n`]) {
    assert.throws(() => readDatabaseConfig({ ...valid, DATABASE_READ_URL: value }), {
      code: "configuration", message: /^DATABASE_READ_URL: /,
    });
    try {
      readDatabaseConfig({ ...valid, DATABASE_READ_URL: value });
    } catch (error) {
      if (value?.trim()) assert.equal(error.message.includes(value), false);
      assert.equal(error.cause, undefined);
    }
  }
  assert.throws(() => readDatabaseConfig({ DATABASE_READ_URL: readUrl }), {
    code: "configuration", message: /^DATABASE_GRADING_URL: /,
  });
});

test("rejects destinations outside the published development endpoint", () => {
  for (const destination of ["localhost:54322/postgres", "[::1]:54322/postgres",
    "192.0.2.1:54322/postgres", "127.0.0.1:5432/postgres", "127.0.0.1/postgres",
    "127.0.0.1:54322", "127.0.0.1:54322/other", "127.0.0.1:54322/postgres/other",
    "127.0.0.1:54322/other/../postgres", "127.0.0.1:054322/postgres"]) {
    assert.throws(() => readDatabaseConfig({ ...valid, DATABASE_READ_URL: readUrl.replace(target, destination) }),
      { code: "configuration", message: /^DATABASE_READ_URL: / });
  }
});

test("rejects ambiguous URL syntax, connection overrides and TLS parameters", () => {
  for (const suffix of ["?", "#", "?host=remote.invalid", "?user=postgres", "?options=overrides",
    "?sslmode=disable", "?sslmode=verify-full", "?sslrootcert=file", "?ssl=1", "#fragment"]) {
    assert.throws(() => readDatabaseConfig({ ...valid, DATABASE_READ_URL: readUrl + suffix }),
      { code: "configuration", message: /^DATABASE_READ_URL: / });
  }
  assert.throws(() => readDatabaseConfig({ ...valid, DATABASE_READ_URL: readUrl.replace("%40", "@") }),
    { code: "configuration", message: /^DATABASE_READ_URL: / });
});

test("only the explicit disposable calendar endpoint is allowed during a rehearsal", () => {
  const token = "1234567890abcdef12345678";
  const endpoint = `127.0.0.1:54323/integration_${token}_calendar`;
  const rehearsal = {
    DATABASE_LOCAL_TEST_ID: token,
    DATABASE_READ_URL: readUrl.replace(target, endpoint),
    DATABASE_GRADING_URL: gradingUrl.replace(target, endpoint),
  };
  assert.equal(readDatabaseConfig(rehearsal).read.database, `integration_${token}_calendar`);
  assert.equal(readDatabaseConfig(rehearsal).grading.port, 54323);
  for (const override of [undefined, "../postgres", token.replace("1", "0")]) {
    assert.throws(() => readDatabaseConfig({ ...rehearsal, DATABASE_LOCAL_TEST_ID: override }), { code: "configuration" });
  }
  assert.throws(() => readDatabaseConfig({ ...rehearsal, DATABASE_GRADING_URL: gradingUrl }), { code: "configuration" });
});

test("rejects shared credentials, reserved identities and administrative fallback", () => {
  for (const user of ["postgres", "supabase_admin", "%73upabase_admin", "pg_monitor", "service_role", "root", "EnsinaMath_Read", "unprovisioned", "ensinamath_grading", "ensinamath_editor_exec"]) {
    assert.throws(() => readDatabaseConfig({ ...valid, DATABASE_READ_URL: readUrl.replace("ensinamath_read", user) }),
      { code: "configuration", message: /^DATABASE_READ_URL: / });
  }
  assert.throws(() => readDatabaseConfig({ ...valid, DATABASE_GRADING_URL: gradingUrl.replace("ensinamath_grading", "ensinamath_read") }),
    { code: "configuration", message: /^DATABASE_GRADING_URL: / });
  assert.throws(() => readDatabaseConfig({ ...valid, DATABASE_GRADING_URL: gradingUrl.replace("grading-fixture", "read%40fixture") }),
    { code: "configuration", message: /DATABASE_READ_URL.*DATABASE_GRADING_URL/ });
  assert.throws(() => readDatabaseConfig({
    DATABASE_MIGRATION_URL: readUrl, TEST_DATABASE_ADMIN_URL: readUrl,
    PGUSER: "postgres", PGHOST: "127.0.0.1", PGPORT: "54322", PGPASSWORD: "admin-fixture",
  }), { code: "configuration", message: /^DATABASE_READ_URL: / });
});

test("auth rehearsals require the isolated port for both runtime roles", () => {
  const endpoint = "127.0.0.1:55432/postgres";
  const rehearsal = { DATABASE_AUTH_TEST: "1", DATABASE_READ_URL: readUrl.replace(target, endpoint),
    DATABASE_GRADING_URL: gradingUrl.replace(target, endpoint) };
  assert.equal(readDatabaseConfig(rehearsal).grading.port, 55432);
  assert.throws(() => readDatabaseConfig({ ...rehearsal, DATABASE_READ_URL: readUrl }), { code: "configuration" });
  assert.throws(() => readDatabaseConfig({ ...rehearsal, DATABASE_AUTH_TEST: undefined }), { code: "configuration" });
  assert.throws(() => readDatabaseConfig({ ...rehearsal, DATABASE_LOCAL_TEST_ID: "1234567890abcdef12345678" }), { code: "configuration" });
});

test("pins connection options even when pg sees conflicting environment values", () => {
  const overrides = {
    PGUSER: "postgres", PGPASSWORD: "admin-fixture", PGHOST: "remote.invalid", PGPORT: "9999",
    PGDATABASE: "other", PGOPTIONS: "-c role=postgres", PGSSLMODE: "no-verify", PGSSLNEGOTIATION: "direct",
    PGREPLICATION: "database", PGAPPNAME: "other", PGCLIENT_ENCODING: "LATIN1", PGCONNECT_TIMEOUT: "999",
  };
  const previous = process.env;
  try {
    process.env = { ...previous, ...overrides };
    const pools = createDatabasePools(() => readDatabaseConfig(valid), (options) => new Client(options));
    const client = pools.get("read");
    assert.equal(client.host, "127.0.0.1");
    assert.equal(client.port, 54322);
    assert.equal(client.password, "read@fixture");
    assert.equal(client.ssl, false);
    assert.equal(client.sslNegotiation, "postgres");
    assert.equal(client.connectionParameters.connect_timeout, 3);
    assert.deepEqual(client.getStartupConf(), {
      user: "ensinamath_read", database: "postgres", application_name: "ensinamath-read",
      options: "-c client_encoding=UTF8", replication: "false",
    });
  } finally {
    process.env = previous;
  }
});

function poolFixture(end = async () => {}) {
  let reads = 0;
  const created = [];
  const reported = [];
  const pools = createDatabasePools(() => { reads++; return readDatabaseConfig(valid); }, (options) => {
    const pool = Object.assign(new EventEmitter(), { end: () => end(options.user) });
    created.push({ pool, options });
    return pool;
  }, (error) => reported.push(error));
  return { pools, created, reported, reads: () => reads };
}

test("creates and reuses one independent pool per purpose on demand", () => {
  const { pools, created, reads, reported } = poolFixture();
  assert.equal(reads(), 0);
  assert.equal(created.length, 0);
  const read = pools.get("read");
  assert.equal(created.length, 1);
  assert.equal(pools.get("read"), read);
  const grading = pools.get("grading");
  assert.notEqual(grading, read);
  assert.equal(pools.get("grading"), grading);
  assert.equal(reads(), 1);
  assert.deepEqual(created.map(({ options }) => [options.user, options.max,
    options.connectionTimeoutMillis, options.idleTimeoutMillis]), [
    ["ensinamath_read", 2, 3000, 10000], ["ensinamath_grading", 2, 3000, 10000],
  ]);
  read.emit("error", new Error(readUrl));
  assert.equal(reported[0].code, "idle_connection");
  assert.equal(reported[0].message.includes(readUrl), false);
  assert.equal(reported[0].cause, undefined);
});

test("validates the pair before creating even the first pool", () => {
  const pools = createDatabasePools(() => readDatabaseConfig({ DATABASE_READ_URL: readUrl }), () => assert.fail(), assert.fail);
  assert.throws(() => pools.get("read"), { code: "configuration", message: /^DATABASE_GRADING_URL: / });
});

test("rejects invalid pool purposes before any environment read or driver fallback", () => {
  const { pools, created, reads } = poolFixture();
  for (const purpose of [undefined, "constructor", "admin-fixture"]) {
    assert.throws(() => pools.get(purpose), { code: "configuration" });
  }
  assert.equal(reads(), 0);
  assert.deepEqual(created, []);
});

test("closes only created pools, shares shutdown and allows reopening after it completes", async () => {
  const { promise, resolve } = Promise.withResolvers();
  const ended = [];
  const { pools, reads } = poolFixture(async (user) => { ended.push(user); await promise; });
  await pools.close();
  assert.equal(reads(), 0);
  const first = pools.get("grading");
  const closing = pools.close();
  assert.equal(pools.close(), closing);
  assert.throws(() => pools.get("read"), { code: "closing" });
  resolve();
  await closing;
  assert.deepEqual(ended, ["ensinamath_grading"]);
  assert.notEqual(pools.get("grading"), first);
  assert.equal(reads(), 2);
  await pools.close();
});

test("attempts to close both pools and blocks new pools when shutdown fails", async () => {
  const ended = [];
  const { pools } = poolFixture(async (user) => {
    ended.push(user);
    if (user === "ensinamath_read") throw new Error(readUrl);
  });
  pools.get("read");
  pools.get("grading");
  const closing = pools.close();
  await assert.rejects(closing, { code: "shutdown" });
  assert.deepEqual(ended, ["ensinamath_read", "ensinamath_grading"]);
  assert.equal(pools.close(), closing);
  assert.throws(() => pools.get("read"), { code: "closing" });
});

function transactionFixture(responses = {}) {
  const calls = [];
  const client = Object.assign(new EventEmitter(), {
    async query(sql, values) {
      calls.push(values === undefined ? sql : [sql, values]);
      if (responses[sql] instanceof Error) throw responses[sql];
      return { command: responses[sql] ?? sql, rows: [{ value: 1 }] };
    },
    release(discard) { calls.push(discard ? "discard" : "release"); },
  });
  const pool = { async connect() { calls.push("connect"); return client; } };
  return { calls, client, pool };
}

test("reports connection failures without exposing driver details", async () => {
  await assert.rejects(runTransaction({ async connect() { throw new Error(readUrl); } }, assert.fail),
    (error) => error.code === "connection" && !error.message.includes(readUrl) && error.cause === undefined);
});

test("executes all transaction commands on one checkout and releases it after commit", async () => {
  const { calls, pool } = transactionFixture();
  assert.equal(await runTransaction(pool, async (query) => (await query("SELECT $1", [1])).rows[0].value), 1);
  assert.deepEqual(calls, ["connect", "BEGIN", ["SELECT $1", [1]], "COMMIT", "release"]);
});

test("rejects queries retained beyond the transaction callback", async () => {
  const { calls, pool } = transactionFixture();
  const query = await runTransaction(pool, async (query) => query);
  await assert.rejects(query("SELECT 2"), { code: "transaction_closed" });
  assert.deepEqual(calls, ["connect", "BEGIN", "COMMIT", "release"]);
});

test("rolls back work failures while preserving the original error", async () => {
  const original = new Error("work failed");
  const { calls, pool } = transactionFixture();
  await assert.rejects(runTransaction(pool, async () => { throw original; }), (error) => error === original);
  assert.deepEqual(calls, ["connect", "BEGIN", "ROLLBACK", "release"]);
});

test("discards a connection after rollback failure and preserves the original error", async () => {
  const original = new Error("work failed");
  const { calls, pool } = transactionFixture({ ROLLBACK: new Error("rollback failed") });
  await assert.rejects(runTransaction(pool, async () => { throw original; }), (error) => error === original);
  assert.deepEqual(calls, ["connect", "BEGIN", "ROLLBACK", "discard"]);
});

test("handles socket errors while a transaction holds the client and discards it", async () => {
  const { calls, client, pool } = transactionFixture();
  await assert.rejects(runTransaction(pool, async () => { client.emit("error", new Error(readUrl)); }),
    (error) => error.code === "connection" && !error.message.includes(readUrl));
  assert.deepEqual(calls, ["connect", "BEGIN", "ROLLBACK", "discard"]);
  assert.equal(client.listenerCount("error"), 0);
});

test("discards after failed BEGIN or uncertain COMMIT", async () => {
  for (const [command, code, expected] of [
    ["BEGIN", "transaction_begin", ["BEGIN"]], ["COMMIT", "transaction_commit", ["BEGIN", "COMMIT", "ROLLBACK"]],
  ]) {
    const original = new Error(readUrl);
    const { calls, pool } = transactionFixture({ [command]: original });
    await assert.rejects(runTransaction(pool, async () => 1),
      (error) => error.code === code && !error.message.includes(readUrl) && error.cause === undefined);
    assert.deepEqual(calls, ["connect", ...expected, "discard"]);
  }
});

test("preserves the safe query error when rollback also fails", async () => {
  const failedQuery = "SELECT fail";
  const { calls, pool } = transactionFixture({ [failedQuery]: new Error(readUrl), ROLLBACK: new Error(gradingUrl) });
  let original;
  await assert.rejects(runTransaction(pool, async (query) => {
    try {
      await query(failedQuery);
    } catch (error) {
      original = error;
      throw error;
    }
  }), (error) => error === original && error.code === "query" && !error.message.includes(readUrl) && error.cause === undefined);
  assert.deepEqual(calls, ["connect", "BEGIN", failedQuery, "ROLLBACK", "discard"]);
});

test("does not report success if PostgreSQL already rolled back on COMMIT", async () => {
  const { calls, pool } = transactionFixture({ COMMIT: "ROLLBACK" });
  await assert.rejects(runTransaction(pool, async () => 1), { code: "transaction_rolled_back" });
  assert.deepEqual(calls, ["connect", "BEGIN", "COMMIT", "release"]);
});
