import assert from "node:assert/strict";
import { Pool } from "pg";
import { createDatabasePools } from "../../src/lib/database/pools.ts";
import { runTransaction } from "../../src/lib/database/transaction.ts";
import { requireLocal } from "../check-local-db-network.mjs";

const selectPid = "SELECT pg_backend_pid() AS pid";
const rows = async (client, sql, values) => (await client.query(sql, values)).rows;
const presentation = "fixture_public.presentation";
const answer = "fixture_private.answer";

export async function testDriver({ run, config, admin, checkInterrupted }) {
  const created = [];
  const reported = [];
  const makePools = (settings) => createDatabasePools(() => settings, (options) => {
    const pool = new Pool(options);
    created.push(pool);
    return pool;
  }, (error) => reported.push(error));
  const pools = makePools(config);
  const writes = makePools({ read: config.admin, grading: config.grading });
  const wrongPassword = makePools({ ...config, read: { ...config.read, password: run.passwords.grading } });
  let passed = 0;
  const check = async (name, exercise) => {
    checkInterrupted();
    try {
      await exercise();
    } catch {
      requireLocal(false, `Teste de integração falhou: ${name}.`);
    }
    passed++;
    console.log(`  ok - ${name}`);
  };

  try {
    await admin.query(`
      GRANT USAGE ON SCHEMA fixture_public TO ${run.roles.read}, ${run.roles.grading};
      GRANT USAGE ON SCHEMA fixture_private TO ${run.roles.grading};
      GRANT SELECT ON ${presentation} TO ${run.roles.read}, ${run.roles.grading};
      GRANT SELECT ON ${answer} TO ${run.roles.grading};
    `);
    await check("inicialização sob demanda e pools distintos", async () => {
      assert.equal(created.length, 0);
      const read = pools.get("read");
      assert.equal(created.length, 1);
      assert.equal(read.totalCount, 0);
      assert.equal(pools.get("read"), read);
      const grading = pools.get("grading");
      assert.notEqual(grading, read);
      assert.equal(grading.totalCount, 0);
    });
    const read = pools.get("read");
    const grading = pools.get("grading");
    await check("conexões autenticadas, parâmetros e caracteres especiais", async () => {
      const payload = "á \\ ' \" ; -- ? @ # 😀";
      for (const [pool, role] of [[read, run.roles.read], [grading, run.roles.grading]]) {
        assert.deepEqual(await rows(pool, "SELECT current_user AS role, $1::text AS value", [payload]),
          [{ role, value: payload }]);
      }
    });
    await check("limite de dois clientes, fila, timeout e reutilização em cada pool", async () => {
      for (const pool of [read, grading]) {
        const first = await pool.connect();
        let second;
        let firstReleased = false;
        try {
          second = await pool.connect();
          const [a] = await rows(first, selectPid);
          const [b] = await rows(second, selectPid);
          assert.notEqual(a.pid, b.pid);
          const pending = pool.query(selectPid);
          assert.equal(pool.waitingCount, 1);
          assert.equal(pool.totalCount, 2);
          first.release();
          firstReleased = true;
          assert.deepEqual((await pending).rows, [a]);
          const held = await pool.connect();
          try {
            const started = performance.now();
            await assert.rejects(runTransaction(pool, assert.fail), { code: "connection" });
            assert.ok(performance.now() - started >= 2_900);
            assert.equal(pool.waitingCount, 0);
            assert.equal(pool.totalCount, 2);
          } finally {
            held.release();
          }
          assert.deepEqual(await rows(pool, selectPid), [a]);
        } finally {
          if (!firstReleased) first.release();
          second?.release();
        }
      }
    });
    await check("credencial errada é recusada e erro público preserva sigilo", async () => {
      const pool = wrongPassword.get("read");
      await assert.rejects(pool.connect(), { code: "28P01" });
      await assert.rejects(runTransaction(pool, assert.fail), (error) => error.code === "connection" &&
        error.cause === undefined && Object.values(run.passwords).every((password) => !error.stack.includes(password)) &&
        !error.stack.includes("postgresql://"));
      assert.equal(pool.totalCount, 0);
    });
    await check("atributos, associações, propriedade e grants efetivos", async () => {
      const roles = [run.roles.read, run.roles.grading];
      const attributes = await rows(admin, `
        SELECT rolname, rolcanlogin, NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR
          rolreplication OR rolinherit) AS restricted,
          NOT EXISTS (SELECT 1 FROM pg_auth_members WHERE member = r.oid) AS no_memberships,
          NOT EXISTS (SELECT 1 FROM pg_roles other WHERE other.oid <> r.oid AND pg_has_role(r.oid, other.oid, 'MEMBER')) AS no_inherited
        FROM pg_roles r WHERE rolname = ANY($1::text[]) ORDER BY rolname`, [roles]);
      assert.deepEqual(attributes, roles.toSorted().map((rolname) =>
        ({ rolname, rolcanlogin: true, restricted: true, no_memberships: true, no_inherited: true })));
      const owners = await rows(admin, `
        SELECT nspowner::regrole::text AS owner FROM pg_namespace WHERE nspname IN ('fixture_public', 'fixture_private')
        UNION ALL SELECT relowner::regrole::text FROM pg_class WHERE oid IN ('${presentation}'::regclass, '${answer}'::regclass)
        UNION ALL SELECT datdba::regrole::text FROM pg_database WHERE datname = current_database()`);
      assert.deepEqual(owners, Array.from({ length: 5 }, () => ({ owner: run.roles.admin })));
      const directGrants = await rows(admin, `
        WITH objects AS (
          SELECT nspname AS object, nspowner AS owner, nspacl AS acl
            FROM pg_namespace WHERE nspname IN ('fixture_public', 'fixture_private', 'public')
          UNION ALL
          SELECT oid::regclass::text, relowner, relacl
            FROM pg_class WHERE oid IN ('${presentation}'::regclass, '${answer}'::regclass)
          UNION ALL
          SELECT 'database', datdba, datacl FROM pg_database WHERE datname = current_database()
        )
        SELECT object, grantor::regrole::text AS source, grantee::regrole::text AS role,
               privilege_type AS privilege, is_grantable AS delegable
        FROM objects, LATERAL aclexplode(acl) WHERE grantee <> owner
        ORDER BY object, role, privilege`);
      assert.deepEqual(directGrants, [
        ...["editor", "grading", "ingest", "migrator", "read"].map((role) => ["database", `ensinamath_${role}`, "CONNECT"]),
        ["database", run.roles.grading, "CONNECT"], ["database", run.roles.read, "CONNECT"],
        ["fixture_private", run.roles.grading, "USAGE"], [answer, run.roles.grading, "SELECT"],
        ["fixture_public", run.roles.grading, "USAGE"], ["fixture_public", run.roles.read, "USAGE"],
        [presentation, run.roles.grading, "SELECT"], [presentation, run.roles.read, "SELECT"],
      ].map(([object, role, privilege]) => ({ object, source: run.roles.admin, role, privilege, delegable: false })));
      for (const role of [...roles, "public"]) {
        const runtime = role !== "public";
        const grader = role === run.roles.grading;
        const [grants] = await rows(admin, `
          SELECT has_database_privilege($1, current_database(), 'CONNECT') AS connect,
            has_database_privilege($1, current_database(), 'CREATE,TEMP') AS database_write,
            has_schema_privilege($1, 'public', 'CREATE,USAGE') AS public_schema,
            has_schema_privilege($1, 'fixture_public', 'USAGE') AS visible_schema,
            has_schema_privilege($1, 'fixture_private', 'USAGE') AS private_schema,
            has_schema_privilege($1, 'fixture_public', 'CREATE,USAGE WITH GRANT OPTION') OR
              has_schema_privilege($1, 'fixture_private', 'CREATE,USAGE WITH GRANT OPTION') AS schema_admin,
            has_table_privilege($1, '${presentation}', 'SELECT') AS visible_data,
            has_table_privilege($1, '${answer}', 'SELECT') AS private_data,
            has_table_privilege($1, '${presentation}', 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN,SELECT WITH GRANT OPTION') OR
              has_table_privilege($1, '${answer}', 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN,SELECT WITH GRANT OPTION') AS table_admin
        `, [role]);
        assert.deepEqual(grants, { connect: runtime, database_write: false, public_schema: false, visible_schema: runtime,
          private_schema: grader, schema_admin: false, visible_data: runtime, private_data: grader, table_admin: false });
      }
    });
    await check("papéis autenticados respeitam o acesso e recusam operações editoriais e administrativas", async () => {
      assert.deepEqual(await rows(read, `SELECT title FROM ${presentation}`), [{ title: "Demonstração" }]);
      await assert.rejects(read.query(`SELECT answer FROM ${answer}`), { code: "42501" });
      assert.deepEqual(await rows(grading, `SELECT answer FROM ${answer} WHERE id = $1`, [1]), [{ answer: 42 }]);
      for (const pool of [read, grading]) {
        for (const statement of [
          `UPDATE ${presentation} SET title = 'indevido'`, `DELETE FROM ${answer}`,
          "CREATE TABLE fixture_public.unauthorized (id integer)", "CREATE TEMP TABLE unauthorized (id integer)",
          "CREATE ROLE unauthorized", "CREATE DATABASE unauthorized", "ALTER ROLE CURRENT_USER SUPERUSER",
          `GRANT ${run.roles.admin} TO CURRENT_USER`, `SET ROLE ${run.roles.admin}`,
        ]) await assert.rejects(pool.query(statement), { code: "42501" });
      }
      assert.equal(await runTransaction(grading, async (query) =>
        (await query(`SELECT answer FROM ${answer} WHERE id = $1`, [1])).rows[0].answer), 42);
    });

    const writer = writes.get("read");
    await check("commit persiste e usa o mesmo backend em toda a transação", async () => {
      const pid = await runTransaction(writer, async (query) => {
        const { rows: [first] } = await query(selectPid);
        await query(`INSERT INTO ${presentation} VALUES ($1, $2)`, [2, "Commit"]);
        assert.deepEqual((await query(selectPid)).rows, [first]);
        return first.pid;
      });
      assert.deepEqual(await rows(read, `SELECT title FROM ${presentation} WHERE id = 2`), [{ title: "Commit" }]);
      assert.deepEqual(await rows(writer, selectPid), [{ pid }]);
    });
    await check("rollback por erro do callback preserva a instância do erro", async () => {
      const original = new Error("erro sintético do callback");
      await assert.rejects(runTransaction(writer, async (query) => {
        await query(`INSERT INTO ${presentation} VALUES (3, 'Rollback')`);
        throw original;
      }), (error) => error === original);
      assert.deepEqual(await rows(read, `SELECT id FROM ${presentation} WHERE id = 3`), []);
    });
    await check("constraint SQL preserva erro seguro e COMMIT abortado é rejeitado", async () => {
      const before = await rows(writer, selectPid);
      let original;
      await assert.rejects(runTransaction(writer, async (query) => {
        await query(`INSERT INTO ${presentation} VALUES (4, 'Antes da constraint')`);
        try {
          await query(`INSERT INTO ${presentation} VALUES (1, 'Duplicada')`);
        } catch (error) {
          original = error;
          throw error;
        }
      }), (error) => error === original && error.code === "query");
      await assert.rejects(runTransaction(writer, async (query) => {
        await query(`INSERT INTO ${presentation} VALUES (5, 'Antes do abort')`);
        await assert.rejects(query(`INSERT INTO ${presentation} VALUES (1, 'Duplicada')`), { code: "query" });
      }), { code: "transaction_rolled_back" });
      assert.deepEqual(await rows(read, `SELECT id FROM ${presentation} WHERE id IN (4, 5)`), []);
      assert.deepEqual(await rows(writer, selectPid), before);
    });
    await check("backend interrompido é descartado e nenhuma transação fica aberta", async () => {
      let backend;
      await assert.rejects(runTransaction(writer, async (query) => {
        backend = (await query(selectPid)).rows[0].pid;
        await query(`INSERT INTO ${presentation} VALUES (6, 'Antes da interrupção')`);
        assert.deepEqual(await rows(admin, `
          SELECT pg_terminate_backend(pid, 3000) AS terminated FROM pg_stat_activity
          WHERE pid = $1 AND usename = $2 AND datname = current_database() AND application_name = 'ensinamath-read'
        `, [backend, run.roles.admin]), [{ terminated: true }]);
      }), (error) => ["connection", "transaction_commit"].includes(error.code));
      assert.notEqual((await rows(writer, selectPid))[0].pid, backend);
      assert.deepEqual(await rows(read, `SELECT id FROM ${presentation} WHERE id = 6`), []);
      assert.deepEqual(await rows(admin, `
        SELECT pid FROM pg_stat_activity WHERE datname = current_database()
          AND application_name LIKE 'ensinamath-%' AND state LIKE 'idle in transaction%'
      `), []);
    });
    await check("encerramento drena clientes e elimina as sessões dos pools", async () => {
      const checkedOut = await read.connect();
      const pending = pools.close();
      try {
        assert.throws(() => pools.get("read"), { code: "closing" });
        assert.equal(pools.close(), pending);
      } finally {
        checkedOut.release();
      }
      await Promise.all([pending, writes.close(), wrongPassword.close()]);
      assert.equal(created.every((pool) => pool.totalCount === 0), true);
      assert.equal(reported.length, 0);
    });
    console.log(`Driver PostgreSQL: ${passed} testes de integração aprovados.`);
  } finally {
    await Promise.all([pools.close(), writes.close(), wrongPassword.close()]);
  }
}
