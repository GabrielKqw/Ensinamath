import assert from "node:assert/strict";
import { test } from "node:test";

import {
  expected, isLoopbackBinding, validateArgs, validateEffectiveConfig, validateContainer, verifyWindowsListeners, runLifecycle,
} from "../scripts/check-local-db-network.mjs";

const id = "a".repeat(64);
const imageId = `sha256:${"b".repeat(64)}`;
const root = "C:/work/ensinamath";
const ports = { "5432/tcp": [{ HostIp: "127.0.0.1", HostPort: "54322" }] };
const composePort = { host_ip: "127.0.0.1", published: "54322", target: 5432, protocol: "tcp", mode: "ingress" };
const config = {
  name: expected.project,
  services: { db: {
    image: expected.image, container_name: expected.container, ports: [composePort], command: null, entrypoint: null,
    networks: { database: null }, volumes: [{ type: "volume", source: "data", target: expected.dataPath, volume: {} }],
    environment: { POSTGRES_PASSWORD: "synthetic", PGPASSWORD: "synthetic", PGDATABASE: "postgres", PGPORT: "5432" },
    restart: "no", stop_grace_period: "30s",
    healthcheck: {
      test: ["CMD", "pg_isready", "-h", "127.0.0.1", "-p", "5432", "-d", "postgres", "-U", "supabase_admin"],
      interval: "2s", timeout: "2s", retries: 15, start_period: "10s",
    },
  } },
  volumes: { data: { name: expected.volume, driver: "local" } },
  networks: { database: { name: expected.network, driver: "bridge", ipam: {} } },
};
const owned = {
  Id: id, Name: `/${expected.container}`, Image: imageId,
  Config: { Image: expected.image, Labels: {
    "com.docker.compose.project": expected.project, "com.docker.compose.service": "db",
    "com.docker.compose.project.working_dir": root,
  } },
  HostConfig: { PortBindings: ports, NetworkMode: expected.network, RestartPolicy: { Name: "no" } },
  Mounts: [{ Type: "volume", Name: expected.volume, Destination: expected.dataPath, RW: true }],
  NetworkSettings: { Networks: { [expected.network]: {} }, Ports: ports },
  State: { Running: false, Status: "created" },
};

for (const [name, entries] of Object.entries({
  "sem HostIp": [{ HostPort: "54322" }],
  "com HostIp vazio": [{ HostIp: "", HostPort: "54322" }],
  "IPv4 amplo": [{ HostIp: "0.0.0.0", HostPort: "54322" }],
  "IPv6 amplo adicional": [...ports["5432/tcp"], { HostIp: "::", HostPort: "54322" }],
  "porta divergente": [{ HostIp: "127.0.0.1", HostPort: "54323" }],
})) {
  test(`recusa publicação ${name}`, () => assert.equal(isLoopbackBinding({ "5432/tcp": entries }), false));
}

test("a configuração efetiva exige o endereço explícito e um único serviço", () => {
  validateEffectiveConfig(config, "synthetic");
  assert.throws(() => validateEffectiveConfig({ ...config, services: { ...config.services, extra: {} } }, "synthetic"));
  assert.throws(() => validateEffectiveConfig({ ...config, services: { db: { ...config.services.db, ports: [{ ...composePort, host_ip: "::" }] } } }, "synthetic"));
  assert.throws(() => validateEffectiveConfig({ ...config, services: { db: { ...config.services.db, privileged: true } } }, "synthetic"));
});

test("recusa alvo remoto e argumentos extras antes de chamar o Docker", () => {
  assert.equal(validateArgs(["start"]), "start");
  assert.throws(() => validateArgs(["start", "--remote=postgresql://outside.example/postgres"]));
  assert.throws(() => validateArgs(["--context", "another-context", "start"]));
});

test("inspeção exige identidade, imagem, rede, volume e mapeamentos corretos", () => {
  validateContainer(owned, root, id, imageId);
  for (const changes of [
    { Name: "/another" }, { Id: "b".repeat(64) }, { Image: "sha256:another" },
    { Mounts: [{ ...owned.Mounts[0], Name: "supabase_db_ensinamath-local" }] },
    { NetworkSettings: { Networks: { bridge: {} }, Ports: ports } },
    { HostConfig: { ...owned.HostConfig, PortBindings: { "5432/tcp": [{ HostIp: "", HostPort: "54322" }] } } },
    { State: { ...owned.State, Running: true }, NetworkSettings: { ...owned.NetworkSettings, Ports: null } },
    { HostConfig: { ...owned.HostConfig, RestartPolicy: { Name: "always" } } },
  ]) assert.throws(() => validateContainer({ ...owned, ...changes }, root, id, imageId));
});

test("o Windows precisa confirmar a porta livre ou um único listener IPv4 loopback", () => {
  verifyWindowsListeners([], false);
  verifyWindowsListeners(["127.0.0.1"], true);
  for (const listeners of [[], ["0.0.0.0"], ["127.0.0.1", "::"], ["::1"], undefined]) {
    assert.throws(() => verifyWindowsListeners(listeners, true));
  }
  assert.throws(() => verifyWindowsListeners(["127.0.0.1"], false));
});

function driver({ current, listeners = [], failInspection = false, failReady = false } = {}) {
  const calls = [];
  const actions = {
    find: () => current ? id : undefined,
    inspect: () => {
      if (failInspection) throw new Error("inspection failed");
      return current ?? owned;
    },
    beforeStart: () => {
      calls.push("preflight");
      if (listeners.length) throw new Error("occupied port");
    },
    create: () => { calls.push("create"); current = owned; return id; },
    start: (target) => { calls.push(["start", target]); },
    ready: async (target) => {
      calls.push(["ready", target]);
      if (failReady) throw new Error("unverified listener");
    },
    stop: (target) => { calls.push(["stop", target]); },
  };
  return { calls, actions };
}

test("não cria o contêiner se a porta já estiver ocupada", async () => {
  const { calls, actions } = driver({ listeners: ["127.0.0.1"] });
  await assert.rejects(runLifecycle("start", root, actions, imageId), /occupied/);
  assert.deepEqual(calls, ["preflight"]);
});

test("falha de inspeção impede a partida e o encerramento de alvo desconhecido", async () => {
  const { calls, actions } = driver({ current: owned, failInspection: true });
  await assert.rejects(runLifecycle("start", root, actions, imageId), /inspection/);
  await assert.rejects(runLifecycle("stop", root, actions), /inspection/);
  assert.deepEqual(calls, []);
});

test("primeira partida cria e inicia o ID inspecionado", async () => {
  const { calls, actions } = driver();
  await runLifecycle("start", root, actions, imageId);
  assert.deepEqual(calls, ["preflight", "create", ["start", id], ["ready", id]]);
});

test("reinício usa o contêiner parado e partida repetida só revalida", async () => {
  const stopped = driver({ current: owned });
  await runLifecycle("start", root, stopped.actions, imageId);
  assert.deepEqual(stopped.calls, ["preflight", ["start", id], ["ready", id]]);
  const running = driver({ current: { ...owned, State: { Running: true, Status: "running" } } });
  await runLifecycle("start", root, running.actions, imageId);
  assert.deepEqual(running.calls, [["ready", id]]);
});

test("falha pós-partida encerra exclusivamente o ID validado", async () => {
  const { calls, actions } = driver({ current: owned, failReady: true });
  await assert.rejects(runLifecycle("start", root, actions, imageId), /unverified/);
  assert.deepEqual(calls, ["preflight", ["start", id], ["ready", id], ["stop", id]]);
});

test("uma publicação ampla em um contêiner já ativo aciona encerramento por ID", async () => {
  const running = { ...owned, State: { Running: true, Status: "running" },
    NetworkSettings: { ...owned.NetworkSettings, Ports: { "5432/tcp": [{ HostIp: "::", HostPort: "54322" }] } },
  };
  const { calls, actions } = driver({ current: running });
  await assert.rejects(runLifecycle("start", root, actions, imageId));
  assert.deepEqual(calls, [["stop", id]]);
});

test("status recusa inspeção inconclusiva sem tentar conexão", async () => {
  const running = { ...owned, State: { Running: true, Status: "running" } };
  const { calls, actions } = driver({ current: running, failInspection: true });
  await assert.rejects(runLifecycle("status", root, actions, imageId), /inspection/);
  assert.deepEqual(calls, []);
});

test("encerramento normal usa apenas o ID pertencente ao projeto", async () => {
  const running = { ...owned, State: { Running: true, Status: "running" } };
  const { calls, actions } = driver({ current: running });
  await runLifecycle("stop", root, actions);
  assert.deepEqual(calls, [["stop", id]]);
  const foreign = driver({ current: { ...running, Name: "/other-db" } });
  await assert.rejects(runLifecycle("stop", root, foreign.actions));
  assert.deepEqual(foreign.calls, []);
});
