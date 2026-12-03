import assert from "node:assert/strict";
import test from "node:test";
import { parseImport, parseElapsed } from "../src/features/account/progress-input.ts";

const answer = {
  challengeId: "00000000-0000-4000-8000-000000000001",
  itemId: "00000000-0000-4000-8000-000000000002",
  date: "2026-12-03",
  alternativeId: "A",
  correct: false,
  elapsedMs: 2400,
};

test("accepts only bounded study data in an import", () => {
  assert.deepEqual(parseImport([answer]), [answer]);
  assert.equal(parseImport([{ ...answer, owner: answer.itemId }]), null);
  assert.equal(parseImport([{ ...answer, date: "2026-02-30" }]), null);
  assert.equal(parseImport([{ ...answer, elapsedMs: -1 }]), null);
  assert.equal(parseImport([{ ...answer, alternativeId: "x".repeat(257) }]), null);
  assert.equal(parseImport(Array(101).fill(answer)), null);
  assert.equal(parseImport([answer, { ...answer, correct: true }]), null);
  assert.equal(parseElapsed(86_400_001), null);
});
