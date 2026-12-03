import { X509Certificate } from "node:crypto";
import type { ClientConfig } from "pg";
import { DatabaseError } from "./errors.ts";

const runtimeVariables = {
  read: "DATABASE_READ_URL",
  grading: "DATABASE_GRADING_URL",
} as const;

export type DatabasePurpose = keyof typeof runtimeVariables;
type RuntimeVariable = (typeof runtimeVariables)[DatabasePurpose];

type LocalConnection = ClientConfig & {
  user: string;
  password: string;
  replication: "false";
};

const runtimeRoles: Record<RuntimeVariable, string> = {
  DATABASE_READ_URL: "ensinamath_read",
  DATABASE_GRADING_URL: "ensinamath_grading",
};
const controlCharacter = /[\u0000-\u001f\u007f-\u009f]/u;
const localDestination = { host: "127.0.0.1", port: 54322, database: "postgres" } as const;
const sharedPooler = /^([a-z0-9][a-z0-9-]{0,61}[a-z0-9]\.pooler\.supabase\.com):6543\/postgres$/;

function invalidConnection(variable: RuntimeVariable, reason: string) {
  return new DatabaseError("configuration", `${variable}: ${reason}`);
}

function parseRuntimeUrl(value: string | undefined, variable: RuntimeVariable, expectedUser: string) {
  const invalid = (reason: string) => invalidConnection(variable, reason);
  if (!value?.trim()) throw invalid("informe uma URL de runtime.");
  if (!/^postgres(?:ql)?:\/\//i.test(value)) throw invalid("use o protocolo postgres ou postgresql.");
  if (/[?#]/.test(value)) throw invalid("parâmetros de conexão, TLS na URL e fragmentos são proibidos.");
  if (/[\s\\]/u.test(value) || controlCharacter.test(value)) throw invalid("a URL contém caracteres inválidos.");

  const separator = value.indexOf("@");
  if (separator === -1 || separator !== value.lastIndexOf("@")) {
    throw invalid("informe credenciais explícitas e codifique caracteres reservados.");
  }

  let user: string;
  let password: string;
  try {
    const url = new URL(value);
    user = decodeURIComponent(url.username);
    password = decodeURIComponent(url.password);
  } catch {
    throw invalid("informe uma URL PostgreSQL bem formada.");
  }

  if (user !== expectedUser) {
    const role = runtimeRoles[variable];
    throw invalid(expectedUser === role ? `use o papel ${role}.` : `use o papel ${role}.<referência-do-projeto>.`);
  }
  if (!password.trim() || controlCharacter.test(password)) {
    throw invalid("informe uma senha válida e explícita.");
  }

  return { endpoint: value.slice(separator + 1), user, password };
}

function parseLocalConnection(
  value: string | undefined, variable: RuntimeVariable, destination: Parameters<typeof localConnectionOptions>[0],
): LocalConnection {
  const { endpoint, user, password } = parseRuntimeUrl(value, variable, runtimeRoles[variable]);
  const localEndpoint = `${destination.host}:${destination.port}/${destination.database}`;
  if (endpoint !== localEndpoint) throw invalidConnection(variable, `use o destino local ${localEndpoint}.`);
  return localConnectionOptions(destination, user, password);
}

export function localConnectionOptions(
  destination: { host: "127.0.0.1"; port: number; database: string },
  user: string,
  password: string,
): LocalConnection {
  return {
    ...destination,
    user,
    password,
    ssl: false,
    sslnegotiation: "postgres",
    client_encoding: "UTF8",
    options: "-c client_encoding=UTF8",
    replication: "false",
  };
}

type DatabaseEnvironment = Readonly<Record<string, string | undefined>>;

function readLocalConfig(env: DatabaseEnvironment) {
  const testId = env.DATABASE_LOCAL_TEST_ID;
  const authTest = env.DATABASE_AUTH_TEST;
  if (authTest !== undefined && (authTest !== "1" || testId !== undefined)) {
    throw new DatabaseError("configuration", "Configuração inválida do banco descartável de contas.");
  }
  if (testId !== undefined && !/^[0-9a-f]{24}$/.test(testId)) {
    throw new DatabaseError("configuration", "Identificador do banco descartável inválido.");
  }
  const destination = authTest === "1" ? { ...localDestination, port: 55432 } : testId === undefined ? localDestination : {
    host: localDestination.host, port: 54323, database: `integration_${testId}_calendar`,
  };
  return {
    mode: "local" as const,
    read: parseLocalConnection(env.DATABASE_READ_URL, runtimeVariables.read, destination),
    grading: parseLocalConnection(env.DATABASE_GRADING_URL, runtimeVariables.grading, destination),
  };
}

function readManagedConfig(env: DatabaseEnvironment) {
  if (env.DATABASE_LOCAL_TEST_ID !== undefined || env.DATABASE_AUTH_TEST !== undefined) {
    throw new DatabaseError("configuration", "Remova os identificadores de testes locais do ambiente Supabase.");
  }
  if (env.PGOPTIONS || env.PGREPLICATION) {
    throw new DatabaseError("configuration", "Remova PGOPTIONS e PGREPLICATION do ambiente Supabase.");
  }
  const project = env.SUPABASE_DB_PROJECT_REF;
  if (!project || !/^[a-z0-9]{20}$/.test(project)) {
    throw new DatabaseError("configuration", "SUPABASE_DB_PROJECT_REF: informe a referência válida do projeto Supabase.");
  }
  const ca = env.DATABASE_TLS_CA_PEM?.trim();
  try {
    if (!ca || !/^-----BEGIN CERTIFICATE-----\r?\n[A-Za-z0-9+/=\r\n]+\r?\n-----END CERTIFICATE-----$/.test(ca) ||
      !new X509Certificate(ca).ca) throw new Error();
  } catch {
    throw new DatabaseError("configuration", "DATABASE_TLS_CA_PEM: informe o certificado CA do Supabase em formato PEM.");
  }

  function connection(variable: RuntimeVariable) {
    const { endpoint, user, password } = parseRuntimeUrl(env[variable], variable, `${runtimeRoles[variable]}.${project}`);
    const host = sharedPooler.exec(endpoint)?.[1];
    if (!host) throw invalidConnection(variable, "use o pooler transacional compartilhado do Supabase na porta 6543.");
    return {
      host, port: 6543, database: "postgres", user, password,
      ssl: { ca, rejectUnauthorized: true, minVersion: "TLSv1.2" },
      sslnegotiation: "postgres",
    } satisfies ClientConfig;
  }

  const read = connection(runtimeVariables.read);
  const grading = connection(runtimeVariables.grading);
  if (read.host !== grading.host) {
    throw new DatabaseError("configuration", "DATABASE_READ_URL e DATABASE_GRADING_URL exigem o mesmo host Supabase.");
  }
  return { mode: "supabase" as const, read, grading };
}

export function readDatabaseConfig(env: DatabaseEnvironment) {
  const mode = env.DATABASE_RUNTIME || "local";
  if (mode !== "supabase" && (mode !== "local" || env.VERCEL === "1")) {
    throw new DatabaseError("configuration", "DATABASE_RUNTIME: use local no desenvolvimento ou supabase no ambiente gerenciado.");
  }
  const config = mode === "supabase" ? readManagedConfig(env) : readLocalConfig(env);

  if (config.read.password === config.grading.password) {
    throw new DatabaseError("configuration", "DATABASE_READ_URL e DATABASE_GRADING_URL exigem senhas distintas.");
  }

  return config;
}
