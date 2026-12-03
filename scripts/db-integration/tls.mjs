import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Socket } from "node:net";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { rootCertificates } from "node:tls";
import { Pool } from "pg";
import { readDatabaseConfig } from "../../src/lib/database/config.ts";
import { createDatabasePools } from "../../src/lib/database/pools.ts";
import { requireLocal } from "../check-local-db-network.mjs";

const host = "tls-fixture.pooler.supabase.com";
const wrongHost = "wrong-fixture.pooler.supabase.com";
const project = "abcdefghijklmnopqrst";
const certDir = "/tmp/ensinamath-db-tls";

export async function testManagedTls({ run, bootstrap, docker, id, workdir }) {
  assert.equal(run.host, "127.0.0.1");
  const gitOpenSsl = join(process.env.ProgramFiles ?? "", "Git", "usr", "bin", "openssl.exe");
  const openssl = existsSync(gitOpenSsl) ? gitOpenSsl : "openssl";
  function generate(...args) {
    requireLocal(spawnSync(openssl, args, { cwd: workdir, timeout: 10_000, windowsHide: true }).status === 0,
      "O OpenSSL local não gerou o certificado TLS descartável.");
  }
  generate("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=EnsinaMath-TLS-fixture",
    "-addext", "basicConstraints=critical,CA:TRUE", "-keyout", "ca.key", "-out", "ca.crt");
  generate("req", "-newkey", "rsa:2048", "-nodes", "-subj", `/CN=${host}`, "-keyout", "server.key", "-out", "server.csr");
  writeFileSync(join(workdir, "server.ext"), `subjectAltName=DNS:${host}\n`);
  generate("x509", "-req", "-in", "server.csr", "-CA", "ca.crt", "-CAkey", "ca.key", "-CAcreateserial",
    "-days", "1", "-extfile", "server.ext", "-out", "server.crt");
  const ca = readFileSync(join(workdir, "ca.crt"), "utf8");
  const exec = ["exec", "-i", "--user", "postgres", id, "sh", "-ec"];
  docker([...exec, `umask 077; mkdir ${certDir}; cat > ${certDir}/server.key`], readFileSync(join(workdir, "server.key")));
  docker([...exec, `umask 077; cat > ${certDir}/server.crt`], readFileSync(join(workdir, "server.crt")));
  const role = (purpose) => `ensinamath_${purpose}.${project}`;
  const url = (purpose, endpoint) => `postgresql://${role(purpose)}:${run.passwords[purpose]}@${endpoint}:6543/postgres`;

  async function probe(certificate, endpoint, exercise) {
    const env = {
      DATABASE_RUNTIME: "supabase",
      SUPABASE_DB_PROJECT_REF: project,
      DATABASE_TLS_CA_PEM: certificate,
      DATABASE_READ_URL: url("read", endpoint),
      DATABASE_GRADING_URL: url("grading", endpoint),
    };
    class LoopbackSocket extends Socket {
      connect(port, hostname) {
        assert.equal(port, 6543);
        assert.equal(hostname, endpoint);
        // Route only the disposable probe locally while pg verifies the managed hostname.
        return super.connect(run.port, run.host);
      }
    }
    const pools = createDatabasePools(() => readDatabaseConfig(env), (options) =>
      new Pool({ ...options, stream: new LoopbackSocket() }), assert.fail);
    try {
      await exercise(pools);
    } finally {
      await pools.close();
    }
  }

  async function configureSsl(mode) {
    await bootstrap.query(mode === "on" ? "ALTER SYSTEM SET ssl = on" : "ALTER SYSTEM SET ssl = off");
    await bootstrap.query("SELECT pg_reload_conf()");
    for (let attempt = 0; attempt < 30; attempt++) {
      if ((await bootstrap.query("SHOW ssl")).rows[0].ssl === mode) return;
      await wait(100);
    }
    assert.fail("O PostgreSQL descartável não confirmou a configuração TLS.");
  }

  await bootstrap.query("SET default_transaction_read_only = off");
  try {
    for (const purpose of ["read", "grading"]) {
      const { rows: [sql] } = await bootstrap.query(
        "SELECT format('CREATE ROLE %I LOGIN NOINHERIT PASSWORD %L', $1::text, $2::text) AS create_role, " +
        "format('GRANT CONNECT ON DATABASE postgres TO %I', $1::text) AS connect_grant",
        [role(purpose), run.passwords[purpose]],
      );
      await bootstrap.query(sql.create_role);
      await bootstrap.query(sql.connect_grant);
    }
    await configureSsl("off");
    await probe(ca, host, async (pools) => {
      await assert.rejects(pools.get("read").query("SELECT 1"), { message: "The server does not support SSL connections" });
    });

    await bootstrap.query(`ALTER SYSTEM SET ssl_cert_file = '${certDir}/server.crt'`);
    await bootstrap.query(`ALTER SYSTEM SET ssl_key_file = '${certDir}/server.key'`);
    await configureSsl("on");
    await probe(ca, host, async (pools) => {
      for (const purpose of ["read", "grading"]) {
        const { rows } = await pools.get(purpose).query(
          "SELECT current_user AS role, ssl, $1::text AS value FROM pg_stat_ssl WHERE pid = pg_backend_pid()",
          ["EnsinaMath"],
        );
        assert.deepEqual(rows, [{ role: role(purpose), ssl: true, value: "EnsinaMath" }]);
      }
    });
    await probe(rootCertificates[0], host, async (pools) => {
      await assert.rejects(pools.get("read").query("SELECT 1"), { code: "UNABLE_TO_VERIFY_LEAF_SIGNATURE" });
    });
    await probe(ca, wrongHost, async (pools) => {
      await assert.rejects(pools.get("read").query("SELECT 1"), { code: "ERR_TLS_CERT_ALTNAME_INVALID" });
    });
    console.log("  ok - TLS obrigatório, CA e hostname verificados no PostgreSQL descartável");
  } finally {
    await bootstrap.query("SET default_transaction_read_only = on");
  }
}
