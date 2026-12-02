import { resolve } from "node:path";
import { runBatch } from "./batch.mts";
import { IngestionError } from "./contracts.mts";
import { openAuthorizedImporter, openLocalImporter } from "./database.mts";
import { runAuthorizedIngestion } from "./persistent.mts";
import { inspectPersistentDatabase } from "../check-local-db-network.mjs";
import { checkExtractor } from "./extract.mts";
import { runAssistance } from "./assistance.mts";
import { openPreparation, runExtraction, stageNormalization, withPreparation } from "./preparation.mts";
import { writePreview } from "./preview.mts";

const itemCommands = new Set(["--normalize", "--preview", "--assist-request", "--assist-receive",
  "--assist-context", "--assist-triage", "--compare-key"]);

async function readPassword() {
  if (process.stdin.isTTY) throw new Error("invalid_destination");
  let password = "";
  for await (const chunk of process.stdin) {
    password += String(chunk);
    if (password.length > 66) throw new Error("invalid_destination");
  }
  return password.replace(/\r?\n$/, "");
}

async function main(args: string[]) {
  const [mode, batchId, database, cluster] = args;
  const workspace = resolve(import.meta.dirname, "../..");
  if (mode === "--dry-run" && args.length === 2) return runBatch({ workspace, batchId });
  if (mode === "--check-extractor" && args.length === 1) {
    await checkExtractor();
    return [{ result: "extractor_limits_verified" }];
  }
  if (mode === "--extract" && args.length === 2) {
    const location = await openPreparation(workspace, batchId);
    return withPreparation(location, () => runExtraction(location));
  }
  if (itemCommands.has(mode) && args.length === 3) {
    const itemId = database;
    const location = await openPreparation(workspace, batchId);
    return withPreparation(location, () => mode === "--normalize" ? stageNormalization(location, itemId) :
      mode === "--preview" ? writePreview(location, itemId) : runAssistance(location, itemId, mode));
  }
  if (mode === "--apply" && args.length === 4) {
    const importer = await openLocalImporter({ database, cluster, password: await readPassword() });
    try {
      return await runBatch({ workspace, batchId, importDraft: importer.importDraft });
    } finally {
      await importer.close();
    }
  }
  if (mode === "--apply-persistent" && args.length === 3) {
    return runAuthorizedIngestion({
      workspace, batchId, authorizationSha256: database,
      connect: async (target) => {
        if (target.port !== 54322 || target.database !== "postgres" ||
            inspectPersistentDatabase(workspace).cluster !== target.cluster) throw new Error("invalid_destination");
        return openAuthorizedImporter(target, await readPassword());
      },
    });
  }
  throw new Error("invalid_usage");
}

try {
  const receipts = await main(process.argv.slice(2));
  for (const receipt of receipts) console.log(JSON.stringify(receipt));
  if (receipts.some(({ result }) => result === "failed")) process.exitCode = 1;
} catch (error) {
  const safe = error instanceof IngestionError ? error.code : error instanceof Error &&
    ["invalid_usage", "invalid_destination", "invalid_authorization", "invalid_manifest", "batch_locked", "extractor_unavailable", "extractor_cleanup_failed", "pdf_worker_failed",
      "pdf_limit"].includes(error.message) ? error.message : "batch_error";
  console.error(`Ingestão interrompida (${safe}).`);
  if (safe === "invalid_usage") {
    console.error("Use --extract ou --dry-run <lote>, ou --apply <lote> <banco descartável> <cluster> com senha via stdin.");
    console.error("Para o destino persistente local use --apply-persistent <lote> <SHA-256 da autorização>, com senha via stdin.");
    console.error("Use --check-extractor para verificar os limites do processo Python.");
    console.error("Para um item use --normalize, --preview, --assist-request, --assist-receive, --assist-context, --assist-triage ou --compare-key <lote> <item>.");
  }
  process.exitCode = 1;
}
