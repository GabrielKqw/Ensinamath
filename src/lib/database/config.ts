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

const reservedRole = /^(?:pg_|supabase_)|^(?:postgres|admin|administrator|root|authenticator|anon|authenticated|service_role|dashboard_user|pgbouncer)$/;
const controlCharacter = /[\u0000-\u001f\u007f-\u009f]/u;
const localDestination = { host: "127.0.0.1", port: 54322, database: "postgres" } as const;
const localEndpoint = `${localDestination.host}:${localDestination.port}/${localDestination.database}`;

function parseLocalConnection(value: string | undefined, variable: RuntimeVariable): LocalConnection {
  const invalid = (reason: string) => new DatabaseError("configuration", `${variable}: ${reason}`);

  if (!value?.trim()) throw invalid("informe uma URL de runtime.");
  if (!/^postgres(?:ql)?:\/\//i.test(value)) throw invalid("use o protocolo postgres ou postgresql.");
  if (/[?#]/.test(value)) throw invalid("parâmetros de conexão, TLS na URL e fragmentos são proibidos.");
  if (/[\s\\]/u.test(value) || controlCharacter.test(value)) throw invalid("a URL contém caracteres inválidos.");

  const separator = value.indexOf("@");
  if (separator === -1 || separator !== value.lastIndexOf("@")) {
    throw invalid("informe credenciais explícitas e codifique caracteres reservados.");
  }
  if (value.slice(separator + 1) !== localEndpoint) throw invalid(`use o destino local ${localEndpoint}.`);

  let url: URL;
  let user: string;
  let password: string;
  try {
    url = new URL(value);
    user = decodeURIComponent(url.username);
    password = decodeURIComponent(url.password);
  } catch {
    throw invalid("informe uma URL PostgreSQL bem formada.");
  }

  // shortcut: a validação do nome só barra identidades conhecidas, adote os nomes exatos ao provisionar os papéis.
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(user) || reservedRole.test(user)) {
    throw invalid("informe uma identidade de aplicação não reservada.");
  }
  if (!password.trim() || controlCharacter.test(password)) {
    throw invalid("informe uma senha válida e explícita.");
  }

  return localConnectionOptions(localDestination, user, password);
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

export function readDatabaseConfig(env: Readonly<Record<string, string | undefined>>) {
  const read = parseLocalConnection(env.DATABASE_READ_URL, runtimeVariables.read);
  const grading = parseLocalConnection(env.DATABASE_GRADING_URL, runtimeVariables.grading);

  if (read.user === grading.user || read.password === grading.password) {
    throw new DatabaseError("configuration", "DATABASE_READ_URL e DATABASE_GRADING_URL exigem papéis e senhas distintos.");
  }

  return { read, grading };
}
