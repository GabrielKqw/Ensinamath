import assert from "node:assert/strict";
import test from "node:test";
import { resolveDifficulty } from "../src/features/daily-challenge/difficulty.ts";

test("accepts all three URL difficulty values", () => {
  for (const value of ["easy", "medium", "hard"]) {
    assert.equal(resolveDifficulty(value), value);
  }
});

test("uses easy when difficulty is missing or invalid", () => {
  for (const value of [undefined, "", "unknown", "HARD", "constructor"]) {
    assert.equal(resolveDifficulty(value), "easy");
  }
});

test("uses easy when the difficulty parameter is ambiguous", () => {
  assert.equal(resolveDifficulty(["medium", "hard"]), "easy");
  assert.equal(resolveDifficulty(["hard", "hard"]), "easy");
});
