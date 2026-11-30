import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const accessModule = new URL("../../src/features/daily-challenge/challenge-access.ts", import.meta.url);
const databaseModule = new URL("../../src/lib/database/server.ts", import.meta.url);
let nextLoad = 0;

export async function loadChallengeAccessForNode(pools) {
  assert.equal(Object.hasOwn(globalThis, "ensinamathDatabasePools"), false);
  const accessUrl = new URL(`?test=${++nextLoad}`, accessModule).href;
  const databaseUrl = new URL(`?test=${nextLoad}`, databaseModule).href;
  globalThis.ensinamathDatabasePools = pools;
  // The standalone Node test runner lacks Next.js's server-only resolution.
  const hook = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === "server-only" && [accessUrl, databaseUrl].includes(context.parentURL)) {
        return { url: "data:text/javascript,export%20%7B%7D", shortCircuit: true };
      }
      const resolved = nextResolve(specifier, context);
      return context.parentURL === accessUrl && resolved.url === databaseModule.href
        ? { ...resolved, url: databaseUrl }
        : resolved;
    },
  });
  try {
    const access = await import(accessUrl);
    const { queryDatabase } = await import(databaseUrl);
    return { ...access, queryDatabase };
  } finally {
    hook.deregister();
    delete globalThis.ensinamathDatabasePools;
  }
}
