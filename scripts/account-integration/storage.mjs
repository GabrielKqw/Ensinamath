import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { restoreCalendarCatalog } from "../db-integration/calendar.mjs";
import { planCalendar } from "../calendar/planner.mjs";
import { start } from "./browser.mjs";
import { api, site } from "./stack.mjs";

export async function testStorage(stack, snapshot) {
  const directory = process.env.DAILY_CHALLENGE_ASSET_DIR;
  assert.ok(directory && isAbsolute(directory), "Informe o diretório privado absoluto da figura de E101.");
  const { tables } = JSON.parse(readFileSync(snapshot, "utf8"));
  const assets = tables["question_editorial.content_assets"].filter((asset) =>
    asset.visibility === "presentation" && asset.permission_status === "permitted" && asset.mime_type === "image/png"
    && (!process.env.E2E_E101_ASSET_ID || asset.id === process.env.E2E_E101_ASSET_ID));
  assert.equal(assets.length, 1, "O ensaio precisa identificar uma única figura aprovada de E101.");
  const [asset] = assets;
  assert.match(asset.id, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  const object = asset.id + ".png";
  const bytes = readFileSync(join(directory, object));
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  assert.ok(sha256 === asset.sha256.slice(2), "A figura precisa corresponder ao hash aprovado.");

  const adminKey = stack.env.SUPABASE_AUTH_ADMIN_KEY;
  const client = createClient(api, adminKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const bucket = "ensinamath-figuras";
  const created = await client.storage.createBucket(bucket, {
    public: false, allowedMimeTypes: ["image/png"], fileSizeLimit: 1024 * 1024,
  });
  assert.ok(!created.error, "O bucket privado precisa ser criado no Storage local.");
  const storage = client.storage.from(bucket);
  const uploaded = await storage.upload(object, bytes, { contentType: "image/png", upsert: false });
  assert.ok(!uploaded.error, "O Storage local precisa aceitar a figura aprovada.");
  for (const variant of ["public", "authenticated"]) {
    const denied = await fetch(api + `/storage/v1/object/${variant}/${bucket}/${object}`, {
      headers: { Authorization: "Bearer " + stack.publicKey }, redirect: "error",
    });
    assert.ok(!denied.ok, "A figura privada precisa ficar indisponível sem autorização.");
    await denied.body?.cancel();
  }
  const signed = await storage.createSignedUrl(object, 300);
  assert.ok(signed.data?.signedUrl, "O Storage local precisa assinar a leitura do objeto.");
  const token = new URL(signed.data.signedUrl).searchParams.get("token");
  assert.ok(token);

  const inventory = await restoreCalendarCatalog(stack.admin, tables);
  const versions = inventory.versions.filter(({ id, difficulty }) => difficulty !== "easy"
    || tables["question_catalog.question_versions"].find((version) => version.id === id)?.statement.some((block) =>
      block.kind === "image" && block.assetId === asset.id));
  assert.ok(versions.some(({ difficulty }) => difficulty === "easy"), "A composição de ensaio precisa incluir E101.");
  const { rows: [{ date }] } = await stack.admin.query("SELECT challenge_admin.logical_date()::text AS date");
  const plan = planCalendar({ ...inventory, versions }, date, 1);
  const { rows: [{ result: { reservations: [reservation] } }] } = await stack.admin.query(
    "SELECT challenge_admin.reserve_plan($1) AS result", [JSON.stringify(plan)]);
  await stack.admin.query("SELECT challenge_admin.publish_challenge($1)", [reservation.id]);

  const stop = await start({
    ...stack.env, ACCOUNTS_ENABLED: "0", SUPABASE_AUTH_ADMIN_KEY: "", DAILY_CHALLENGE_ASSET_DIR: "",
    DAILY_CHALLENGE_STORAGE_URL: api, DAILY_CHALLENGE_STORAGE_BUCKET: bucket,
    DAILY_CHALLENGE_STORAGE_TOKENS: JSON.stringify({ [asset.id]: token }),
    DAILY_CHALLENGE_ASSET_HASHES: JSON.stringify({ [asset.id]: sha256 }),
  });
  try {
    const response = await fetch(site + "/?difficulty=easy");
    const html = await response.text();
    assert.ok(response.ok && html.includes('data-asset-id="' + asset.id + '"'));
    assert.ok(html.includes("data:image/png;base64," + bytes.toString("base64")), "O desafio precisa entregar os bytes aprovados de E101.");
    assert.ok(!html.includes(token) && !html.includes(adminKey) && !html.includes("correctAlternativeId"),
      "A página inicial precisa preservar a privacidade dos tokens e do gabarito.");
    assert.equal((await fetch(site + "/assets/" + object)).status, 404);
    console.log("ok - E101 pelo Storage local privado, SHA-256 conferido e HTML sem token, credencial ou gabarito");
  } finally {
    await stop();
  }
}
