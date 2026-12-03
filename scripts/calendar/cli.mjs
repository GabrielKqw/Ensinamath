import { createHash } from "node:crypto";
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { Client } from "pg";
import { localConnectionOptions } from "../../src/lib/database/config.ts";
import { planCalendar } from "./planner.mjs";

const root = realpathSync(join(import.meta.dirname, "../.."));

function privatePath(path, existing) {
  const absolute = resolve(path);
  const target = existing ? realpathSync(absolute) : join(realpathSync(dirname(absolute)), basename(absolute));
  const fromRoot = relative(root, target);
  if (fromRoot !== ".." && !fromRoot.startsWith(".." + sep) && !isAbsolute(fromRoot)) {
    throw new Error("Use um arquivo privado fora da pasta do projeto.");
  }
  return target;
}

function savePlan(inventory, start, count, output) {
  const plan = planCalendar(inventory, start, Number(count));
  const bytes = JSON.stringify(plan, null, 2) + "\n";
  writeFileSync(privatePath(output, false), bytes, { flag: "wx", mode: 0o600 });
  console.log(JSON.stringify({ days: plan.length, first: plan[0].date, last: plan.at(-1).date,
    sha256: createHash("sha256").update(bytes).digest("hex") }, null, 2));
}

async function main([operation, ...args]) {
  if (operation === "plan-offline" && args.length === 4) {
    const [inventory, ...planArgs] = args;
    savePlan(JSON.parse(readFileSync(privatePath(inventory, true), "utf8")), ...planArgs);
    return;
  }
  const arity = { availability: 0, plan: 3, validate: 1, reserve: 2 };
  if (!Object.hasOwn(arity, operation) || args.length !== arity[operation]) {
    throw new Error("Use availability, plan <início> <dias> <arquivo>, validate <arquivo>, "
      + "reserve <arquivo> <sha256-autorizado> ou plan-offline <inventário> <início> <dias> <arquivo>.");
  }
  const write = operation === "reserve";
  let plan;
  if (operation === "validate" || write) {
    const bytes = readFileSync(privatePath(args[0], true));
    if (write && createHash("sha256").update(bytes).digest("hex") !== args[1]) {
      throw new Error("O SHA-256 do arquivo diverge da autorização de reserva.");
    }
    plan = JSON.stringify(JSON.parse(bytes));
  }
  const password = process.env.ENSINAMATH_EDITOR_PASSWORD;
  if (!password) throw new Error("Informe a credencial editorial em ENSINAMATH_EDITOR_PASSWORD.");
  const client = new Client({
    ...localConnectionOptions({ host: "127.0.0.1", port: 54322, database: "postgres" }, "ensinamath_editor", password),
    connectionTimeoutMillis: 5000,
  });
  try {
    await client.connect();
    await client.query(write ? "BEGIN ISOLATION LEVEL READ COMMITTED" : "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const [{ valid }] = (await client.query(`
      SELECT current_database() = 'postgres' AND current_user = 'ensinamath_editor'
        AND session_user = current_user AND inet_server_port() = 5432
        AND current_setting('transaction_read_only') = $1 AS valid`, [write ? "off" : "on"])).rows;
    if (!valid) throw new Error("A sessão PostgreSQL não confirmou o destino e os privilégios editoriais esperados.");
    if (operation === "availability" || operation === "plan") {
      const [{ inventory }] = (await client.query("SELECT challenge_admin.calendar_inventory() AS inventory")).rows;
      await client.query("COMMIT");
      if (operation === "plan") savePlan(inventory, ...args);
      else console.log(JSON.stringify(inventory, null, 2));
      return;
    }
    const sql = write ? "SELECT challenge_admin.reserve_plan($1) AS report" : "SELECT challenge_admin.inspect_plan($1) AS report";
    const [{ report }] = (await client.query(sql, [plan])).rows;
    await client.query("COMMIT");
    console.log(JSON.stringify(report, null, 2));
    if (report.issues.length) process.exitCode = 1;
  } finally {
    await client.end();
  }
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  if (error.detail && error.message.startsWith("calendar_")) console.error(error.detail);
  process.exitCode = 1;
}
