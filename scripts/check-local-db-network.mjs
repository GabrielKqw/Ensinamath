import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import pg from "pg";

const repository = "public.ecr.aws/supabase/postgres";
const digest = "sha256:0b64586fb84124b9070525a6528616594a1aa84a75d84cd4c3d43acc8de3ba92";
export const expected = {
  project: "ensinamath-pg-dev", container: "ensinamath-pg-dev-db",
  network: "ensinamath-pg-dev-network", volume: "ensinamath-pg-dev-data",
  dataPath: "/var/lib/postgresql/data", image: `${repository}:17.12.0.002@${digest}`,
  host: "127.0.0.1", port: 54322,
};
const endpoint = "npipe:////./pipe/dockerDesktopLinuxEngine";
export const healthcheck = {
  test: ["CMD", "pg_isready", "-h", expected.host, "-p", "5432", "-d", "postgres", "-U", "supabase_admin"],
  interval: "2s", timeout: "2s", retries: 15, start_period: "10s",
};
const projectLabel = "com.docker.compose.project";
const dockerContext = "desktop-linux";
const containerId = /^[a-f0-9]{64}$/;

class LocalDbError extends Error {}

export function requireLocal(condition, message) {
  if (!condition) throw new LocalDbError(message);
}

export function validateArgs(args) {
  requireLocal(args.length === 1 && ["start", "status", "stop"].includes(args[0]),
    "Use db:start, db:status ou db:stop sem argumentos de destino.");
  return args[0];
}

export function isLoopbackBinding(ports, target = expected) {
  const published = Object.values(ports ?? {}).filter((bindings) => bindings !== null);
  const bindings = ports?.["5432/tcp"];
  return published.length === 1 && Array.isArray(bindings) && bindings.length === 1 &&
    bindings[0]?.HostIp === target.host && bindings[0].HostPort === String(target.port);
}

export function validateEffectiveConfig(config, password, target = expected, labels) {
  const custom = labels ? { labels } : {};
  try {
    assert.deepEqual(config, {
      name: target.project,
      services: { db: {
        container_name: target.container, image: expected.image, ...custom,
        command: null, entrypoint: null,
        environment: { POSTGRES_PASSWORD: password, PGPASSWORD: password, PGDATABASE: "postgres", PGPORT: "5432" },
        ports: [{ host_ip: target.host, published: String(target.port), target: 5432, protocol: "tcp", mode: "ingress" }],
        networks: { database: null },
        volumes: [{ type: "volume", source: "data", target: target.dataPath, volume: {} }],
        restart: "no", stop_grace_period: "30s", healthcheck,
      } },
      networks: { database: { name: target.network, driver: "bridge", ipam: {}, ...custom } },
      volumes: { data: { name: target.volume, driver: "local", ...custom } },
    });
  } catch {
    throw new LocalDbError("A configuração efetiva do Compose diverge do contrato local do EnsinaMath.");
  }
}

function validateOwner(container, root, id, target = expected) {
  const labels = container?.Config?.Labels;
  const workingDir = labels?.["com.docker.compose.project.working_dir"];
  requireLocal(containerId.test(id) && container?.Id === id && container.Name === `/${target.container}` &&
    labels?.[projectLabel] === target.project && labels["com.docker.compose.service"] === "db" &&
    typeof workingDir === "string" && resolve(workingDir).toLowerCase() === resolve(root).toLowerCase(),
  "O contêiner encontrado não pertence a este checkout do EnsinaMath.");
}

export function validateContainer(container, root, id, imageId, target = expected) {
  validateOwner(container, root, id, target);
  const { Config, HostConfig, Mounts, NetworkSettings, State } = container;
  const [mount] = Mounts ?? [];
  requireLocal(Config.Image === target.image && container.Image === imageId &&
    HostConfig?.NetworkMode === target.network && Object.keys(NetworkSettings?.Networks ?? {}).length === 1 &&
    Object.hasOwn(NetworkSettings.Networks, target.network) && Mounts?.length === 1 &&
    mount.Type === "volume" && mount.Name === target.volume && mount.Destination === target.dataPath && mount.RW === true &&
    !HostConfig.Privileged && !HostConfig.PublishAllPorts && !HostConfig.CapAdd?.length &&
    ["", "no"].includes(HostConfig.RestartPolicy?.Name) && isLoopbackBinding(HostConfig.PortBindings, target) &&
    typeof State?.Running === "boolean" && !State.Paused && !State.Restarting &&
    (State.Running ? State.Status === "running" && isLoopbackBinding(NetworkSettings.Ports, target)
      : ["created", "exited"].includes(State.Status)),
  "A imagem, a rede, o volume ou a publicação do contêiner diverge do contrato local.");
}

export function verifyWindowsListeners(listeners, running, target = expected) {
  const expectedAddresses = running ? [target.host] : [];
  requireLocal(Array.isArray(listeners) && listeners.length === expectedAddresses.length &&
    listeners.every((address, index) => address === expectedAddresses[index]),
  running ? "A escuta da porta no Windows não está restrita a 127.0.0.1." : `A porta ${target.port} já está ocupada no Windows.`);
}

export async function runLifecycle(action, root, driver, imageId) {
  let id = driver.find();
  let container = id && driver.inspect(id);
  if (id) validateOwner(container, root, id);
  if (action === "stop") {
    requireLocal(!id || typeof container.State?.Running === "boolean", "Não foi possível confirmar o estado do contêiner.");
    if (container?.State?.Running) driver.stop(id);
    return "PostgreSQL local parado.";
  }

  if (action === "status") {
    requireLocal(container?.State?.Running, "PostgreSQL local parado.");
    validateContainer(container, root, id, imageId);
    return driver.ready(id);
  }

  const alreadyRunning = container?.State?.Running === true;
  if (!alreadyRunning) {
    driver.beforeStart();
    if (!id) {
      id = driver.create();
      container = driver.inspect(id);
    }
    validateContainer(container, root, id, imageId);
  }

  try {
    if (alreadyRunning) validateContainer(container, root, id, imageId);
    else driver.start(id);
    return await driver.ready(id);
  } catch (error) {
    driver.stop(id);
    throw error;
  }
}

function command(executable, args, env, input) {
  const result = spawnSync(executable, args, { env, input, encoding: "utf8", timeout: 60000, windowsHide: true });
  requireLocal(result.status === 0, executable === "docker"
    ? `Falha no Docker durante ${args[2]}.`
    : "Falha ao inspecionar a escuta no Windows.");
  return result.stdout.trim();
}

function configSource(root) {
  const source = JSON.parse(readFileSync(resolve(root, "compose.postgres.json"), "utf8"));
  const allowsOnly = (object, keys) => object && Object.keys(object).every((key) => keys.includes(key));
  requireLocal(allowsOnly(source, ["name", "services", "volumes", "networks"]) &&
    allowsOnly(source.services, ["db"]) && allowsOnly(source.services.db,
      ["container_name", "image", "environment", "ports", "networks", "volumes", "restart", "stop_grace_period", "healthcheck"]),
  "A configuração local contém serviços, arquivos ou campos inesperados.");
  return JSON.stringify(source);
}

export function localDocker() {
  requireLocal(process.platform === "win32", "Este fluxo requer Docker Desktop com o contexto desktop-linux no Windows.");
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    /^(path|systemroot|systemdrive|windir|programdata|programfiles|programfiles\(x86\)|userprofile|appdata|localappdata|temp|tmp|homedrive|homepath)$/i.test(key)));
  const docker = (args, input) => command("docker", ["--context", dockerContext, ...args], env, input);
  requireLocal(docker(["context", "inspect", dockerContext, "--format", "{{.Endpoints.docker.Host}}"]) === endpoint,
    "O contexto desktop-linux não aponta para o Engine local do Docker Desktop.");
  const engine = JSON.parse(docker(["version", "--format", "{{json .Server}}"]));
  requireLocal(engine.Os === "linux" && Number(engine.Version.split(".")[0]) >= 28,
    "É necessário o Docker Engine Linux 28 ou superior.");
  const listeners = (port) => {
    requireLocal([54322, 54323].includes(port), "Porta de inspeção inesperada.");
    const query = `ConvertTo-Json -Compress -InputObject @(` +
      `Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object LocalPort -eq ${port} | ` +
      `Select-Object -ExpandProperty LocalAddress)`;
    return JSON.parse(command(resolve(env.SystemRoot ?? process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
      ["-NoProfile", "-NonInteractive", "-Command", query], env));
  };
  const imageId = () => {
    const [image] = JSON.parse(docker(["image", "inspect", expected.image]));
    requireLocal(image?.RepoDigests?.includes(`${repository}@${digest}`), "A imagem local não corresponde ao digest fixado.");
    return image.Id;
  };
  return { docker, env, context: dockerContext, listeners, imageId };
}

function verifyPersistentResources(docker, id) {
  const [network] = JSON.parse(docker(["network", "inspect", expected.network]));
  const [volume] = JSON.parse(docker(["volume", "inspect", expected.volume]));
  const engineDefaults = { "com.docker.network.enable_ipv4": "true", "com.docker.network.enable_ipv6": "false" };
  requireLocal(network?.Name === expected.network && network.Driver === "bridge" &&
    network.Labels?.[projectLabel] === expected.project && network.Labels["com.docker.compose.network"] === "database" &&
    Object.keys(network.Containers ?? {}).every((member) => member === id) &&
    Object.entries(network.Options ?? {}).every(([key, value]) => engineDefaults[key] === value) &&
    volume?.Name === expected.volume && volume.Driver === "local" && volume.Labels?.[projectLabel] === expected.project &&
    volume.Labels["com.docker.compose.volume"] === "data" && !Object.keys(volume.Options ?? {}).length,
  "A rede ou o volume persistente não pertence ao projeto local.");
}

export function inspectPersistentDatabase(root) {
  const { docker, imageId, listeners } = localDocker();
  const [container] = JSON.parse(docker(["container", "inspect", expected.container]));
  validateContainer(container, root, container.Id, imageId());
  requireLocal(container.State.Running && container.State.Health?.Status === "healthy", "PostgreSQL local indisponível.");
  verifyPersistentResources(docker, container.Id);
  verifyWindowsListeners(listeners(expected.port), true);
  const users = docker(["container", "ls", "-aq", "--no-trunc", "--filter", `volume=${expected.volume}`]);
  requireLocal(users === container.Id, "O volume persistente tem outro contêiner associado.");
  const control = docker(["exec", container.Id, "pg_controldata", expected.dataPath]);
  const cluster = /^Database system identifier:\s*(\d+)\s*$/m.exec(control)?.[1];
  requireLocal(cluster, "A identidade física do PostgreSQL local não pôde ser confirmada.");
  return { cluster, container: container.Id, volume: expected.volume };
}

async function main() {
  const action = validateArgs(process.argv.slice(2));
  const root = realpathSync(resolve(import.meta.dirname, ".."));
  const { docker, listeners, imageId } = localDocker();

  const find = () => {
    const list = (filter) => docker(["container", "ls", "-aq", "--no-trunc", "--filter", filter]).split(/\s+/).filter(Boolean);
    const ids = [...new Set([...list(`name=^/${expected.container}$`), ...list(`label=${projectLabel}=${expected.project}`)])];
    requireLocal(ids.length <= 1 && ids.every((id) => containerId.test(id)), "Há contêineres inesperados para o projeto local.");
    return ids[0];
  };
  const inspect = (id) => JSON.parse(docker(["container", "inspect", id]))[0];
  const stop = (id) => {
    docker(["container", "stop", "--time", "30", id]);
    requireLocal(inspect(id).State.Running === false, "O encerramento do contêiner não foi confirmado.");
  };
  if (action === "stop") return runLifecycle(action, root, { find, inspect, stop });

  const envFile = resolve(root, "supabase", ".env.postgres.local");
  if (action === "start" && !existsSync(envFile)) {
    requireLocal(!docker(["volume", "ls", "-q", "--filter", `name=^${expected.volume}$`]),
      "O volume já existe. Restaure a credencial privada correspondente antes de iniciar.");
    writeFileSync(envFile, `ENSINAMATH_POSTGRES_PASSWORD=${randomBytes(32).toString("base64url")}\n`, { flag: "wx", mode: 0o600 });
  }
  requireLocal(existsSync(envFile), "A credencial privada do banco local não foi encontrada.");
  const password = /^ENSINAMATH_POSTGRES_PASSWORD=([A-Za-z0-9_-]{43})\r?\n?$/.exec(readFileSync(envFile, "utf8"))?.[1];
  requireLocal(password, "O arquivo privado do banco local está em formato inesperado.");
  const source = configSource(root);
  const compose = (...args) => docker(["compose", "--project-directory", root, "--project-name", expected.project,
    "--env-file", envFile, "--file", "-", ...args], source);
  validateEffectiveConfig(JSON.parse(compose("config", "--format", "json")), password);
  const pinnedImageId = imageId();
  const ready = async (id) => {
    await wait(400);
    const deadline = Date.now() + 60000;
    let snapshot = inspect(id);
    validateContainer(snapshot, root, id, pinnedImageId);
    verifyPersistentResources(docker, id);
    verifyWindowsListeners(listeners(expected.port), true);
    while (snapshot.State.Running && snapshot.State.Health?.Status === "starting" && Date.now() < deadline) {
      await wait(500);
      snapshot = inspect(id);
    }
    validateContainer(snapshot, root, id, pinnedImageId);
    verifyWindowsListeners(listeners(expected.port), true);
    requireLocal(snapshot.State.Health?.Status === "healthy", "O PostgreSQL não passou no healthcheck.");
    const client = new pg.Client({ host: expected.host, port: expected.port, database: "postgres", user: "supabase_admin",
      password, ssl: false, options: "-c default_transaction_read_only=on", connectionTimeoutMillis: 5000, query_timeout: 5000 });
    try {
      await client.connect();
      const { rows: [row] } = await client.query("SELECT 1 AS ok, current_database() AS db, current_setting('server_version') AS version");
      requireLocal(row?.ok === 1 && row.db === "postgres", "O PostgreSQL local não respondeu como esperado.");
      return `PostgreSQL ${row.version} saudável em ${expected.host}:${expected.port}.`;
    } catch {
      throw new LocalDbError("Falha na verificação de conectividade do PostgreSQL local.");
    } finally {
      await client.end();
    }
  };
  return runLifecycle(action, root, {
    find, inspect, stop, ready,
    beforeStart: () => verifyWindowsListeners(listeners(expected.port), false),
    create: () => {
      compose("create", "--no-recreate", "--no-build", "--pull", "never", "db");
      return find();
    },
    start: (id) => {
      verifyPersistentResources(docker, id);
      // Pin the inspected container instead of resolving the service name again.
      docker(["container", "start", id]);
    },
  }, pinnedImageId);
}

if (import.meta.main) {
  try {
    console.log(await main());
  } catch (error) {
    console.error(error instanceof LocalDbError ? error.message : "Não foi possível validar a infraestrutura PostgreSQL local.");
    process.exitCode = 1;
  }
}
