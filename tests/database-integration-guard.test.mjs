import assert from "node:assert/strict";
import test from "node:test";
import {
  createRun, integrationConnections, verifyResources, verifyWitness, validateIntegrationArgs,
} from "../scripts/db-integration/isolation.mjs";
import { verifyTap } from "../scripts/db-integration/sql.mjs";

test("rejects arbitrary destination arguments and inherited database settings", () => {
  assert.throws(() => validateIntegrationArgs(["--remote=postgres://host/database"]));
  assert.throws(() => validateIntegrationArgs(["--fail-after-provision", "54322"]));
  assert.throws(() => validateIntegrationArgs(["--tls-rehearsal", "54322"]));
  assert.deepEqual(validateIntegrationArgs(["--tls-rehearsal"]), { tlsRehearsal: true });
  assert.throws(() => validateIntegrationArgs(["--ingestion-rehearsal", "../external"]));
  assert.throws(() => validateIntegrationArgs(["--ingestion-rehearsal", "batch", "54322"]));
  assert.deepEqual(validateIntegrationArgs(["--ingestion-rehearsal", "batch"]), { batchId: "batch" });
  assert.deepEqual(validateIntegrationArgs(["--frontend-rehearsal", "private.json"]), { frontendSnapshot: "private.json" });
  assert.throws(() => validateIntegrationArgs(["--frontend-rehearsal", "private.json", "54322"]));
  const run = createRun();
  const frontend = createRun({ frontend: true });
  assert.equal(integrationConnections(frontend, frontend.urls).read.database, `integration_${frontend.token}_calendar`);
  assert.throws(() => integrationConnections(run, {
    DATABASE_READ_URL: run.urls.read, DATABASE_GRADING_URL: run.urls.grading,
    PGHOST: "127.0.0.1", PGPORT: "54323",
  }));
});

test("rejects failed, empty, incomplete and out-of-order pgTAP reports", () => {
  const complete = "1..2\nok 1 - first\nok 2 - second";
  const end = "\nensinamath-pgtap-complete";
  verifyTap(complete + end, 2);
  assert.throws(() => verifyTap(complete, 2));
  for (const output of ["", "1..0", "1..2\nok 1 - first", "1..2\nnot ok 1 - first\nok 2 - second",
    "1..2\nok 2 - first\nok 1 - second", complete + "\nBail out!", complete + "\n1..2"]) {
    assert.throws(() => verifyTap(output + end, 2));
  }
});

test("rejects skipped or deferred pgTAP assertions even if the plan matches", () => {
  for (const directive of ["SKIP", "todo"]) {
    assert.throws(() => verifyTap(`1..1\nok 1 - test # ${directive} reason\nensinamath-pgtap-complete`, 1));
  }
});

test("rejects malformed, remote, development and foreign-run URLs before creating clients", () => {
  const run = createRun();
  assert.equal(integrationConnections(run, run.urls).read.port, 54323);
  for (const read of ["", "invalid", run.urls.read.replace("127.0.0.1", "remote.invalid"),
    run.urls.read.replace("54323", "54322"), run.urls.read + "?sslmode=require",
    run.urls.read.replace(run.roles.read, "supabase_admin"), createRun().urls.read]) {
    assert.throws(() => integrationConnections(run, { ...run.urls, read }), {
      message: "O destino PostgreSQL não pertence a esta execução.",
    });
  }
});

test("rejects divergent cluster, database, identity and port before invoking an operation", () => {
  const run = createRun();
  const row = { cluster: "987654", db: run.database, user: run.roles.admin, port: 5432, writable: false };
  verifyWitness(row, row.cluster, run.database, run.roles.admin);
  for (const changes of [{ cluster: "1234" }, { db: "postgres" }, { user: "supabase_admin" },
    { port: 54322 }, { writable: true }]) {
    let mutated = false;
    assert.throws(() => {
      verifyWitness({ ...row, ...changes }, row.cluster, run.database, run.roles.admin);
      mutated = true;
    });
    assert.equal(mutated, false);
  }
});

test("rejects foreign, replaced or shared Compose resources before cleanup", () => {
  const run = createRun();
  const id = "a".repeat(64);
  const label = (type, service) => ({
    "com.docker.compose.project": run.project, ["com.docker.compose." + type]: service,
    "org.ensinamath.integration": run.token,
  });
  const network = { Name: run.network, Id: "b".repeat(64), Driver: "bridge",
    Labels: label("network", "database"), Containers: { [id]: {} } };
  const volume = { Name: run.volume, Driver: "local", Labels: label("volume", "data"), CreatedAt: "now" };
  const snapshot = verifyResources(run, id, network, volume, [id]);
  assert.deepEqual(verifyResources(run, id, network, volume, [id], snapshot), snapshot);
  for (const [badNetwork, badVolume, members] of [
    [{ ...network, Id: "c".repeat(64) }, volume, [id]],
    [{ ...network, Containers: { foreign: {} } }, volume, [id]],
    [network, { ...volume, Name: "ensinamath-pg-dev-data" }, [id]],
    [network, { ...volume, Labels: label("network", "database") }, [id]],
    [network, { ...volume, CreatedAt: "later" }, [id]],
    [network, volume, [id, "foreign"]],
  ]) {
    assert.throws(() => verifyResources(run, id, badNetwork, badVolume, members, snapshot));
  }
});
