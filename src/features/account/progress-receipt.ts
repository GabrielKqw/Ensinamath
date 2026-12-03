import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { parseImport } from "./progress-input";

type Answer = NonNullable<ReturnType<typeof parseImport>>[number];
const secret = () => {
  const value = process.env.ACCOUNT_PROGRESS_SECRET;
  return value && /^[0-9a-f]{64}$/i.test(value) ? Buffer.from(value, "hex") : null;
};
const signature = (key: Buffer, owner: string, payload: string) =>
  createHmac("sha256", key).update("study-answer:v1:" + owner + ":" + payload).digest();

export function issueReceipt(owner: string, answer: Answer) {
  const key = secret();
  if (!key) return null;
  const payload = Buffer.from(JSON.stringify(answer)).toString("base64url");
  return payload + "." + signature(key, owner, payload).toString("base64url");
}

export function readReceipt(owner: string, value: unknown) {
  const key = secret();
  if (!key || typeof value !== "string" || value.length > 4096 ||
    !/^[\w-]+\.[\w-]{43}$/.test(value)) return null;
  const [payload, mac] = value.split(".");
  if (!timingSafeEqual(signature(key, owner, payload), Buffer.from(mac, "base64url"))) return null;
  try {
    return parseImport([JSON.parse(Buffer.from(payload, "base64url").toString("utf8"))])?.[0] ?? null;
  } catch {
    return null;
  }
}
