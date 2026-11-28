import assert from "node:assert/strict";
import test from "node:test";
import { gradeAnswer } from "../src/features/daily-challenge/answer-grading.ts";

const samples = [
  ["question-a", "a1", "a2"],
  ["question-b", "b1", "b2"],
].map(([id, correct, other]) => ({
  question: { id, alternatives: [{ id: correct }, { id: other }] },
  answer: { correctAlternativeId: correct, solution: [{ kind: "text", text: "private explanation for " + id }] },
}));

test("grades correct and incorrect selections and returns only the requested result", () => {
  assert.deepEqual(gradeAnswer(samples, "question-a", "a1"), {
    ok: true,
    correct: true,
    correctAlternativeId: "a1",
    solution: samples[0].answer.solution,
  });
  assert.deepEqual(gradeAnswer(samples, "question-b", "b2"), {
    ok: true,
    correct: false,
    correctAlternativeId: "b1",
    solution: samples[1].answer.solution,
  });
});

test("rejects unknown questions, unknown options and options from other questions", () => {
  for (const [question, alternative] of [
    ["missing", "a1"], ["question-a", "missing"], ["question-a", "b1"],
  ]) {
    assert.deepEqual(gradeAnswer(samples, question, alternative), { ok: false });
  }

  const [sample] = samples;
  const badKey = { ...sample, answer: { ...sample.answer, correctAlternativeId: "b1" } };
  assert.deepEqual(gradeAnswer([badKey], "question-a", "a1"), { ok: false });
});

test("rejects non-string and blank input without coercing it", () => {
  for (const invalid of [null, undefined, 1, true, ["a1"], {}, "", " "]) {
    assert.deepEqual(gradeAnswer(samples, invalid, "a1"), { ok: false });
    assert.deepEqual(gradeAnswer(samples, "question-a", invalid), { ok: false });
  }
});
