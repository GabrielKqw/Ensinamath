import { randomBytes } from "node:crypto";
import { localConnectionOptions } from "../../src/lib/database/config.ts";
import { expected, healthcheck, requireLocal } from "../check-local-db-network.mjs";
import { isBatchName } from "../ingestion/contracts.mts";

export const runLabel = "org.ensinamath.integration";
const projectLabel = "com.docker.compose.project";
const dockerId = /^[a-f0-9]{64}$/;

export function validateIntegrationArgs(args) {
  if (args.length === 0) return {};
  if (args.length === 1 && args[0] === "--fail-after-provision") return { failAfterProvision: true };
  if (args.length === 1 && args[0] === "--tls-rehearsal") return { tlsRehearsal: true };
  if (args.length === 2 && args[0] === "--calendar-rehearsal" && args[1]) return { calendarSnapshot: args[1] };
  if (args.length === 2 && args[0] === "--frontend-rehearsal" && args[1]) return { frontendSnapshot: args[1] };
  requireLocal(args.length === 2 && args[0] === "--ingestion-rehearsal" && isBatchName(args[1]),
    "Use test:db sem destino, --tls-rehearsal, --ingestion-rehearsal <lote-privado>, --calendar-rehearsal <arquivo-privado> ou --frontend-rehearsal <arquivo-privado>.");
  return { batchId: args[1] };
}

export function createRun({ frontend = false } = {}) {
  const token = randomBytes(12).toString("hex");
  const project = `ensinamath-pg-test-${token}`;
  const database = `integration_${token}${frontend ? "_calendar" : ""}`;
  const roles = { bootstrap: "supabase_admin", admin: `it_admin_${token}`,
    read: `it_read_${token}`, grading: `it_grade_${token}` };
  const passwords = Object.fromEntries(Object.keys(roles).map((role) => [role, randomBytes(32).toString("hex")]));
  const host = expected.host;
  const port = 54323;
  const urls = Object.fromEntries(Object.keys(roles).map((role) => [
    role, `postgresql://${roles[role]}:${passwords[role]}@${host}:${port}/${role === "bootstrap" ? "postgres" : database}`,
  ]));
  return { token, project, host, port, database, roles, passwords, urls, image: expected.image,
    container: `${project}-db`, network: `${project}-network`, volume: `${project}-data`, dataPath: expected.dataPath };
}

export function integrationConnections(run, urls) {
  // Only the exact, generated URLs are accepted. No parsing defaults or options.
  requireLocal(urls && Object.keys(urls).length === 4 && Object.keys(run.urls).every((key) =>
    Object.hasOwn(urls, key) && urls[key] === run.urls[key]), "O destino PostgreSQL não pertence a esta execução.");
  return Object.fromEntries(Object.keys(run.roles).map((role) => [role, localConnectionOptions({
    host: run.host, port: run.port, database: role === "bootstrap" ? "postgres" : run.database,
  }, run.roles[role], run.passwords[role])]));
}

export function composeSource(run, labels) {
  return {
    name: run.project,
    services: { db: {
      container_name: run.container, image: run.image, labels,
      environment: {
        POSTGRES_PASSWORD: run.passwords.bootstrap, PGPASSWORD: run.passwords.bootstrap, PGDATABASE: "postgres", PGPORT: "5432",
      },
      ports: [`${run.host}:${run.port}:5432`], networks: ["database"], volumes: [`data:${run.dataPath}`],
      restart: "no", stop_grace_period: "30s", healthcheck,
    } },
    networks: { database: { name: run.network, driver: "bridge", labels } },
    volumes: { data: { name: run.volume, driver: "local", labels } },
  };
}

export function ownsResource(run, labels, type, name) {
  return labels?.[projectLabel] === run.project && labels[runLabel] === run.token &&
    labels[`com.docker.compose.${type}`] === name;
}

export function verifyResources(run, id, network, volume, volumeUsers, snapshot) {
  const engineDefaults = { "com.docker.network.enable_ipv4": "true", "com.docker.network.enable_ipv6": "false" };
  requireLocal(network?.Name === run.network && dockerId.test(network.Id) && network.Driver === "bridge" &&
    ownsResource(run, network.Labels, "network", "database") &&
    Object.keys(network.Containers ?? {}).every((member) => member === id) &&
    Object.entries(network.Options ?? {}).every(([key, value]) => engineDefaults[key] === value) &&
    volume?.Name === run.volume && volume.Driver === "local" && volume.CreatedAt &&
    ownsResource(run, volume.Labels, "volume", "data") && !Object.keys(volume.Options ?? {}).length &&
    volumeUsers.length === (id ? 1 : 0) && volumeUsers.every((member) => member === id),
  "A rede ou o volume não pertence exclusivamente a esta execução.");
  requireLocal(!snapshot || (network.Id === snapshot.network && volume.CreatedAt === snapshot.volumeCreatedAt),
    "A rede ou o volume mudou durante a execução.");
  return { network: network.Id, volumeCreatedAt: volume.CreatedAt };
}

export function verifyWitness(row, cluster, database, user) {
  requireLocal(/^\d+$/.test(cluster) && row?.cluster === cluster && row.db === database &&
    row.user === user && row.port === 5432 && row.writable === false,
  "A conexão não confirmou a identidade PostgreSQL desta execução.");
}
