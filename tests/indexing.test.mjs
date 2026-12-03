import assert from "node:assert/strict";
import test from "node:test";
import config from "../next.config.ts";

test("permits indexing only on the home page of an explicitly enabled production build", async () => {
  const savedEnvironment = process.env.VERCEL_ENV;
  const savedOptIn = process.env.SITE_INDEXABLE;
  const blocked = {
    source: "/:path*",
    headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
  };
  try {
    delete process.env.VERCEL_ENV;
    delete process.env.SITE_INDEXABLE;
    assert.deepEqual(await config.headers(), [blocked]);

    process.env.VERCEL_ENV = "production";
    assert.deepEqual(await config.headers(), [blocked]);

    process.env.SITE_INDEXABLE = "1";
    process.env.VERCEL_ENV = "preview";
    assert.deepEqual(await config.headers(), [blocked]);

    process.env.VERCEL_ENV = "production";
    assert.deepEqual(await config.headers(), [
      blocked,
      { source: "/", headers: [{ key: "X-Robots-Tag", value: "index, follow" }] },
    ]);
  } finally {
    if (savedEnvironment === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = savedEnvironment;
    if (savedOptIn === undefined) delete process.env.SITE_INDEXABLE;
    else process.env.SITE_INDEXABLE = savedOptIn;
  }
});
