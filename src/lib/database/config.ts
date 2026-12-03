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

function parseLocalConnection(
  value: string | undefined, variable: RuntimeVariable, destination: Parameters<typeof localConnectionOptions>[0],
): LocalConnection {
  const invalid = (reason: string) => new DatabaseError("configuration", `${variable}: ${reason}`);
  const localEndpoint = `${destination.host}:${destination.port}/${destination.database}`;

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

  if (user !== runtimeRoles[variable]) {
    throw invalid(`use o papel ${runtimeRoles[variable]}.`);
  }
  if (!password.trim() || controlCharacter.test(password)) {
    throw invalid("informe uma senha válida e explícita.");
  }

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

export function readDatabaseConfig(env: Readonly<Record<string, string | undefined>>) {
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
  const read = parseLocalConnection(env.DATABASE_READ_URL, runtimeVariables.read, destination);
  const grading = parseLocalConnection(env.DATABASE_GRADING_URL, runtimeVariables.grading, destination);

  if (read.password === grading.password) {
    throw new DatabaseError("configuration", "DATABASE_READ_URL e DATABASE_GRADING_URL exigem senhas distintas.");
  }

  return { read, grading };
}
