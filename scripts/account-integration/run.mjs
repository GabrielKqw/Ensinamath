import { realpathSync } from "node:fs";
import { isAbsolute, relative, sep } from "node:path";
import { testBrowser } from "./browser.mjs";
import { createStack } from "./stack.mjs";
import { testStorage } from "./storage.mjs";

const args = process.argv.slice(2);
let snapshot;
if (args.length) {
  if (args.length !== 2 || args[0] !== "--storage-rehearsal") {
    throw new Error("Use run.mjs ou run.mjs --storage-rehearsal <cópia-privada.json>.");
  }
  snapshot = realpathSync(args[1]);
  const fromRoot = relative(realpathSync(process.cwd()), snapshot);
  if (!fromRoot.startsWith(".." + sep) && !isAbsolute(fromRoot)) {
    throw new Error("A cópia privada do catálogo precisa ficar fora do projeto.");
  }
}
const stack = await createStack({ storage: Boolean(snapshot) });
try {
  if (snapshot) await testStorage(stack, snapshot);
  else await testBrowser(stack);
} finally {
  await stack.close();
}
