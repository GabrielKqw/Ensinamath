import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { resolveContentImage } from "../src/components/content/content-image-assets.ts";

const assetId = "00000000-0000-0000-0000-000000000007";
const asset = {
  kind: "image", alt: "Diagrama", assetId,
  resource: { width: 1, height: 1, mimeType: "image/png", sourceLabel: "Crédito" },
};
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP1sAAAAASUVORK5CYII=",
  "base64",
);
const hashMap = (bytes) => JSON.stringify({ [assetId]: createHash("sha256").update(bytes).digest("hex") });
const token = (seconds = 60) => "eyJhbGciOiJIUzI1NiJ9." +
  Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + seconds })).toString("base64url") + ".test";

async function storage(t, respond) {
  const requests = [];
  const server = createServer((req, res) => {
    requests.push(req);
    respond(req, res);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });
  const signedToken = token();
  return { requests, signedToken, env: {
    DAILY_CHALLENGE_STORAGE_URL: `http://127.0.0.1:${server.address().port}`,
    DAILY_CHALLENGE_STORAGE_BUCKET: "private-figures",
    DAILY_CHALLENGE_STORAGE_TOKENS: JSON.stringify({ [assetId]: signedToken }),
    DAILY_CHALLENGE_ASSET_HASHES: hashMap(png),
  } };
}

function reply(res, mime, bytes) {
  res.writeHead(200, { "Content-Type": mime });
  res.end(bytes);
}

test("reads a signed private object by UUID and emits only verified image data", async (t) => {
  const { requests, signedToken, env } = await storage(t, (_, res) => reply(res, "image/png", png));
  assert.deepEqual(await resolveContentImage(asset, env), {
    width: 1, height: 1, src: `data:image/png;base64,${png.toString("base64")}`,
  });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].method, "GET");
  assert.equal(requests[0].url, `/storage/v1/object/sign/private-figures/${assetId}.png?token=${signedToken}`);
  assert.equal(requests[0].headers.authorization, undefined);
  assert.equal(requests[0].headers.apikey, undefined);
});

test("contacts Storage only with an approved asset ID, bucket, origin and unexpired token", async (t) => {
  const { requests, env } = await storage(t, (_, res) => reply(res, "image/png", png));
  assert.equal(await resolveContentImage({ ...asset, assetId: "../secret" }, env), null);
  assert.equal(await resolveContentImage(asset, { ...env, DAILY_CHALLENGE_STORAGE_BUCKET: "../public" }), null);
  assert.equal(await resolveContentImage(asset, { ...env, VERCEL: "1" }), null);
  assert.equal(await resolveContentImage(asset, {
    ...env, DAILY_CHALLENGE_STORAGE_URL: env.DAILY_CHALLENGE_STORAGE_URL + "/other",
  }), null);
  assert.equal(await resolveContentImage(asset, { ...env, DAILY_CHALLENGE_ASSET_HASHES: "{}" }), null);
  assert.equal(await resolveContentImage(asset, { ...env, DAILY_CHALLENGE_STORAGE_TOKENS: "{}" }), null);
  assert.equal(await resolveContentImage(asset, {
    ...env, DAILY_CHALLENGE_STORAGE_TOKENS: JSON.stringify({ [assetId]: token(-60) }),
  }), null);
  assert.equal(requests.length, 0);
});

test("never follows a redirect during a signed-image download", async (t) => {
  const { requests, env } = await storage(t, (req, res) => {
    if (req.url.startsWith("/forwarded")) return reply(res, "image/png", png);
    res.writeHead(302, { Location: "/forwarded" });
    res.end();
  });
  assert.equal(await resolveContentImage(asset, env), null);
  assert.equal(requests.length, 1);
});

test("rejects mislabeled, substituted and non-image objects", async (t) => {
  const html = Buffer.from("<html>Not an image</html>");
  let result = (res) => reply(res, "image/jpeg", png);
  const { requests, env } = await storage(t, (_, res) => result(res));
  assert.equal(await resolveContentImage(asset, env), null);
  result = (res) => reply(res, "image/png", png);
  assert.equal(await resolveContentImage(asset, { ...env, DAILY_CHALLENGE_ASSET_HASHES: hashMap(html) }), null);
  result = (res) => reply(res, "image/png", html);
  assert.equal(await resolveContentImage(asset, { ...env, DAILY_CHALLENGE_ASSET_HASHES: hashMap(html) }), null);
  assert.equal(requests.length, 3);
});

test("cuts off oversized downloads before an open response finishes", { timeout: 3000 }, async (t) => {
  for (const contentLength of [undefined, "1048577"]) {
    const { requests, env } = await storage(t, (_, res) => {
      const headers = { "Content-Type": "image/png" };
      if (contentLength) headers["Content-Length"] = contentLength;
      res.writeHead(200, headers);
      if (contentLength) res.flushHeaders();
      else res.write(Buffer.alloc(1024 * 1024 + 1));
    });
    assert.equal(await resolveContentImage(asset, env), null);
    assert.equal(requests.length, 1);
  }
});
