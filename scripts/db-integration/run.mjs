import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { Client } from "pg";
import {
  localDocker, requireLocal, validateContainer, validateEffectiveConfig, verifyWindowsListeners,
} from "../check-local-db-network.mjs";
import {
  composeSource, createRun, integrationConnections, ownsResource, runLabel,
  validateIntegrationArgs, verifyResources, verifyWitness,
} from "./isolation.mjs";
import { testMigrationsAndTap } from "./sql.mjs";
import { testDriver } from "./driver.mjs";
import { testEditorialConcurrency } from "./editorial.mjs";
import { testOperationalAccess } from "./operational.mjs";
import { testIngestion } from "./ingestion.mjs";
import { testCalendar } from "./calendar.mjs";
import { testManagedTls } from "./tls.mjs";
import { connectQuestionBankLogin, provisionQuestionBankRoles } from "./privileges.mjs";

const root = realpathSync(resolve(import.meta.dirname, "../.."));
const stop = new AbortController();
for (const signal of ["SIGINT", "SIGTERM", "SIGBREAK"]) process.on(signal, () => stop.abort());
const checkInterrupted = () => requireLocal(!stop.signal.aborted, "Execução interrompida.");

let stage = "pré-validação";
try {
  const options = validateIntegrationArgs(process.argv.slice(2));
  for (const key of ["calendarSnapshot", "frontendSnapshot"].filter((key) => options[key])) {
    options[key] = realpathSync(options[key]);
    const fromRoot = relative(root, options[key]);
    requireLocal(fromRoot.startsWith(".." + sep) || isAbsolute(fromRoot), "O arquivo de ensaio deve ficar fora do projeto.");
  }
  for (const key of Object.keys(process.env)) {
    if (/^(PG|(?:TEST_)?DATABASE_|SUPABASE_)/i.test(key)) delete process.env[key];
  }
  await runIntegration(options);
} catch (error) {
  console.error(error.constructor.name === "LocalDbError" ? error.message :
    `Falha na integração PostgreSQL durante ${stage}.`);
  if (error.constructor.name !== "LocalDbError") {
    const code = /^[A-Z0-9_]{1,24}$/.test(error.code ?? "") ? ` (${error.code})` : "";
    const origin = error.stack?.split("\n").find((line) => /^\s+at .*scripts[\\/]db-integration[\\/]/.test(line));
    if (origin) console.error(`${origin.trim()}${code}`);
  }
  process.exitCode = 1;
}

async function runIntegration({ failAfterProvision, batchId, calendarSnapshot, frontendSnapshot, tlsRehearsal }) {
  const { docker, env, listeners, imageId } = localDocker();
  const run = createRun({ frontend: Boolean(frontendSnapshot) });
  const config = integrationConnections(run, run.urls);
  const pinnedImage = imageId();
  const verifyPort = (running) => verifyWindowsListeners(listeners(run.port), running, run);
  const list = (type, filter) => docker([type, "ls", ...(type === "container" ? ["-a"] : []),
    "-q", ...(type === "volume" ? [] : ["--no-trunc"]), "--filter", filter]).split(/\s+/).filter(Boolean);
  const inspect = (type, name) => JSON.parse(docker([type, "inspect", name]))[0];
  const composeMembers = () => list("container", `label=com.docker.compose.project=${run.project}`);
  const users = () => list("container", `volume=${run.volume}`);
  let id;
  let resources;
  let cluster;
  let admin;
  let bootstrap;
  let targetCreated = false;
  let creationAttempted = false;
  let workdir;

  const verifyDocker = () => {
    const container = inspect("container", id);
    validateContainer(container, workdir, id, pinnedImage, run);
    requireLocal(ownsResource(run, container.Config.Labels, "service", "db") &&
      composeMembers().length === 1 && composeMembers()[0] === id, "Identidade do contêiner descartável divergente.");
    const network = inspect("network", run.network);
    resources = verifyResources(run, id, network, inspect("volume", run.volume), users(), resources);
    requireLocal(!container.State.Running || (container.NetworkSettings.Networks[run.network].NetworkID === resources.network &&
      Object.hasOwn(network.Containers ?? {}, id)),
      "O contêiner está conectado a outra rede.");
    return container.State;
  };

  const diskCluster = () => {
    const control = docker(["exec", id, "pg_controldata", run.dataPath]);
    return /^Database system identifier:\s*(\d+)\s*$/m.exec(control)?.[1];
  };
  const witness = async (client, destination) => {
    const { rows: [row] } = await client.query(`
      SELECT system_identifier::text AS cluster, current_database() AS db, current_user AS "user",
             inet_server_port() AS port, NOT current_setting('transaction_read_only')::boolean AS writable
      FROM pg_control_system()
    `);
    verifyWitness(row, cluster, destination.database, destination.user);
  };
  const connectVerified = async (destination) => {
    verifyDocker();
    verifyPort(true);
    requireLocal(/^\d+$/.test(cluster ?? "") && diskCluster() === cluster, "A identidade física do cluster divergiu.");
    const client = new Client({ ...destination, application_name: "ensinamath-integration",
      options: "-c default_transaction_read_only=on", query_timeout: 5000, connectionTimeoutMillis: 5000 });
    client.on("error", () => {});
    try {
      await client.connect();
      await witness(client, destination);
      return client;
    } catch {
      await client.end();
      requireLocal(false, "O PostgreSQL descartável não confirmou a conexão autenticada.");
    }
  };
  const assertTarget = async () => {
    checkInterrupted();
    const proof = await connectVerified(config.admin);
    await proof.end();
  };
  const provisionRoles = async () => {
    // This session was authenticated and matched against pg_controldata in the pinned container.
    await bootstrap.query("SET default_transaction_read_only = off");
    for (const role of ["admin", "read", "grading"]) {
      const { rows: [{ sql }] } = await bootstrap.query("SELECT format('CREATE ROLE %I LOGIN NOINHERIT PASSWORD %L', $1::text, $2::text) AS sql",
        [run.roles[role], run.passwords[role]]);
      await bootstrap.query(role === "admin" ? sql + " SUPERUSER" : sql);
    }
    await bootstrap.query(`CREATE DATABASE ${run.database} OWNER ${run.roles.admin} TEMPLATE template0`);
    targetCreated = true;
    await bootstrap.query("SET default_transaction_read_only = on");
  };

  const cleanup = async () => {
    if (!creationAttempted) return;
    stage = "limpeza segura";
    requireLocal(id && cluster, `A propriedade integral de ${run.project} não foi comprovada. Recursos foram retidos.`);
    if (targetCreated) {
      const targetProof = await connectVerified(config.admin);
      await targetProof.end();
    }
    const proof = await connectVerified(config.bootstrap);
    await proof.end();
    docker(["container", "stop", "--time", "30", id]);
    requireLocal(verifyDocker().Running === false, "O contêiner descartável ainda está ativo.");
    docker(["container", "rm", id]);
    verifyResources(run, undefined, inspect("network", run.network), inspect("volume", run.volume), users(), resources);
    docker(["network", "rm", resources.network]);
    docker(["volume", "rm", run.volume]);
    requireLocal(!composeMembers().length && !list("network", `name=^${run.network}$`).length &&
      !list("volume", `name=^${run.volume}$`).length, "A remoção dos recursos descartáveis não foi confirmada.");
    verifyPort(false);
    console.log(`Limpeza verificada para ${run.project}.`);
  };

  try {
    verifyPort(false);
    requireLocal(!composeMembers().length && !list("container", `name=^/${run.container}$`).length &&
      !list("network", `name=^${run.network}$`).length && !list("volume", `name=^${run.volume}$`).length,
    "Já existem recursos com a identidade descartável proposta.");
    workdir = realpathSync(mkdtempSync(join(tmpdir(), "ensinamath-db-")));
    const envFile = join(workdir, "empty.env");
    writeFileSync(envFile, "", { flag: "wx" });
    const labels = { [runLabel]: run.token };
    const source = JSON.stringify(composeSource(run, labels));
    const compose = (...args) => docker(["compose", "--project-directory", workdir, "--project-name", run.project,
      "--env-file", envFile, "--file", "-", ...args], source);
    validateEffectiveConfig(JSON.parse(compose("config", "--format", "json")), run.passwords.bootstrap, run, labels);
    checkInterrupted();
    stage = "provisionamento";
    console.log(`Provisionando ${run.project}.`);
    creationAttempted = true;
    compose("create", "--no-recreate", "--no-build", "--pull", "never", "db");
    [id] = composeMembers();
    const created = verifyDocker();
    requireLocal(created.Status === "created", "O contêiner descartável já foi iniciado.");
    verifyPort(false);
    docker(["container", "start", id]);
    const deadline = Date.now() + 60_000;
    let state = verifyDocker();
    while (state.Health?.Status === "starting" && Date.now() < deadline) {
      await wait(750);
      state = inspect("container", id).State;
    }
    requireLocal(state.Health?.Status === "healthy", "O PostgreSQL descartável não passou no healthcheck.");
    cluster = diskCluster();
    bootstrap = await connectVerified(config.bootstrap);
    console.log(`Instância ${run.project} identificada e autenticada em 127.0.0.1:54323.`);
    checkInterrupted();
    requireLocal(!failAfterProvision, "Falha controlada após confirmar a instância descartável.");
    if (tlsRehearsal) {
      stage = "TLS com a configuração de runtime Supabase";
      await testManagedTls({ run, bootstrap, docker, id, workdir });
      return;
    }
    await provisionRoles();
    admin = await connectVerified(config.admin);
    await admin.query("SET default_transaction_read_only = off");
    const closeDatabase = (client, database) => client.query(`
      REVOKE ALL ON DATABASE ${database} FROM PUBLIC;
      REVOKE ALL ON SCHEMA public FROM PUBLIC`);
    await closeDatabase(admin, run.database);
    await admin.query(`GRANT CONNECT ON DATABASE ${run.database} TO ${run.roles.read}, ${run.roles.grading}`);
    stage = "provisionamento dos papéis definitivos";
    const logins = await provisionQuestionBankRoles(admin, config.admin);
    const openUpgrade = async () => {
      await assertTarget();
      const database = `${run.database}_upgrade`;
      await admin.query(`CREATE DATABASE ${database} TEMPLATE template0`);
      const upgrade = await connectVerified({ ...config.admin, database });
      try {
        await upgrade.query("SET default_transaction_read_only = off");
        await closeDatabase(upgrade, database);
        await provisionQuestionBankRoles(upgrade, { ...config.admin, database }, logins);
        return upgrade;
      } catch (error) {
        await upgrade.end();
        throw error;
      }
    };
    stage = "migrações e pgTAP";
    mkdirSync(join(workdir, "supabase"));
    writeFileSync(join(workdir, "supabase", "config.json"), JSON.stringify({
      project_id: run.project, db: { port: run.port, major_version: 17, seed: { enabled: false } },
    }), { flag: "wx" });
    const cliPath = join(root, "node_modules", "@supabase", "cli-windows-x64", "bin", "supabase.exe");
    const cli = (args, extraEnv = {}) => spawnSync(cliPath, [...args, "--workdir", workdir], {
      cwd: workdir, env: { ...env, DO_NOT_TRACK: "1", SUPABASE_TELEMETRY_DISABLED: "1", ...extraEnv },
      encoding: "utf8", timeout: 35_000, windowsHide: true,
    });
    if (frontendSnapshot) {
      stage = "migrações do ensaio do frontend";
      const { installFrontendDatabase, rehearseFrontend } = await import("./frontend.mjs");
      const { user, password, host, port, database } = logins[0];
      const migratorUrl = `postgresql://${user}:${encodeURIComponent(password)}@${host}:${port}/${database}`;
      await installFrontendDatabase({ cli, assertTarget, root, workdir, adminUrl: run.urls.admin, migratorUrl });
      stage = "ensaio do frontend com PostgreSQL";
      await rehearseFrontend({ admin, logins: logins.slice(1, 4), snapshot: frontendSnapshot, root });
      return;
    }
    await testMigrationsAndTap({ run, admin, workdir, cli, assertTarget, docker, id, logins, openUpgrade });
    stage = "driver, privilégios e transações";
    await assertTarget();
    await testDriver({ run, config, admin, checkInterrupted });
    stage = "isolamento dos bancos de ensaio";
    await assertTarget();
    // PostgreSQL requires the clean source database to have no open sessions during the copy.
    await admin.end();
    admin = undefined;
    const editorialDatabase = `${run.database}_editorial`;
    const rehearsalDatabase = `${run.database}_rehearsal`;
    const calendarDatabase = `${run.database}_calendar`;
    await bootstrap.query("SET default_transaction_read_only = off");
    try {
      await bootstrap.query(`CREATE DATABASE ${editorialDatabase} OWNER ${run.roles.admin} TEMPLATE ${run.database}`);
      await bootstrap.query(`REVOKE ALL ON DATABASE ${editorialDatabase} FROM PUBLIC;
        GRANT CONNECT ON DATABASE ${editorialDatabase} TO ensinamath_editor`);
      await bootstrap.query(`CREATE DATABASE ${calendarDatabase} OWNER ${run.roles.admin} TEMPLATE ${run.database}`);
      await bootstrap.query(`REVOKE ALL ON DATABASE ${calendarDatabase} FROM PUBLIC;
        GRANT CONNECT ON DATABASE ${calendarDatabase} TO ensinamath_editor, ensinamath_read, ensinamath_grading`);
      if (batchId) {
        await bootstrap.query(`CREATE DATABASE ${rehearsalDatabase} OWNER ${run.roles.admin} TEMPLATE ${run.database}`);
        await bootstrap.query(`REVOKE ALL ON DATABASE ${rehearsalDatabase} FROM PUBLIC;
          GRANT CONNECT ON DATABASE ${rehearsalDatabase} TO ensinamath_ingest`);
      }
    } finally {
      await bootstrap.query("SET default_transaction_read_only = on");
    }

    const destination = logins.find(({ user }) => user === "ensinamath_ingest");
    if (batchId) {
      stage = "ensaio de ingestão do lote privado";
      const rehearsalAdmin = await connectVerified({ ...config.admin, database: rehearsalDatabase });
      try {
        const { rehearseIngestion } = await import("./rehearsal.mjs");
        await rehearseIngestion({
          workspace: root, batchId, admin: rehearsalAdmin, cluster, checkInterrupted,
          destination: { ...destination, database: rehearsalDatabase },
        });
      } finally {
        await rehearsalAdmin.end();
      }
    }

    stage = "concorrência editorial";
    const editorialConfig = { ...config.admin, database: editorialDatabase };
    const editorialAdmin = await connectVerified(editorialConfig);
    try {
      await editorialAdmin.query("SET default_transaction_read_only = off");
      await testEditorialConcurrency({ admin: editorialAdmin, connect: () => connectVerified(editorialConfig),
        connectEditor: () => connectQuestionBankLogin(editorialAdmin, { ...logins[1], database: editorialDatabase }),
        checkInterrupted });
    } finally {
      await editorialAdmin.end();
    }

    stage = "planejamento e materialização do calendário";
    const calendarAdmin = await connectVerified({ ...config.admin, database: calendarDatabase });
    try {
      await calendarAdmin.query("SET default_transaction_read_only = off");
      await testCalendar(calendarAdmin, logins.slice(1, 4).map((login) => ({ ...login, database: calendarDatabase })), calendarSnapshot);
    } finally {
      await calendarAdmin.end();
    }

    stage = "acesso operacional na instalação limpa";
    admin = await connectVerified(config.admin);
    await admin.query("SET default_transaction_read_only = off");
    await admin.query(readFileSync(join(import.meta.dirname, "editorial-fixtures.sql"), "utf8"));
    await testOperationalAccess(run, admin, logins, "instalação limpa");
    stage = "ingestão na instalação limpa";
    await assertTarget();
    await testIngestion(admin, destination, logins[1], "instalação limpa", workdir);
  } catch (error) {
    if (creationAttempted && !cluster && error.constructor.name === "LocalDbError") console.error(error.message);
    throw error;
  } finally {
    try {
      await Promise.all([admin?.end(), bootstrap?.end()]);
      const originalStage = stage;
      await cleanup();
      stage = originalStage;
    } finally {
      if (workdir) rmSync(workdir, { recursive: true });
    }
  }
}
