import assert from "node:assert/strict";
import test from "node:test";
import {
  resolveDifficulty,
  selectQuestionByDifficulty,
} from "../src/features/daily-challenge/difficulty.ts";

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

test("selects the matching public question regardless of sample order", () => {
  const easy = { id: "easy-question", difficulty: "easy" };
  const medium = { id: "medium-question", difficulty: "medium" };
  const hard = { id: "hard-question", difficulty: "hard" };
  const samples = [hard, easy, medium].map((question) => ({
    question,
    answer: { correctAlternativeId: "private", solution: [] },
  }));

  for (const question of [easy, medium, hard]) {
    assert.deepEqual(selectQuestionByDifficulty(samples, question.difficulty), question);
  }
  assert.equal(selectQuestionByDifficulty([], "easy"), undefined);
});
