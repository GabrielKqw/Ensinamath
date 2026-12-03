import assert from "node:assert/strict";
import test from "node:test";
import {
  getAlternativeLabel,
  updateQuestionResponse,
} from "../src/features/daily-challenge/question-selection.ts";

const select = (alternativeId) => ({ type: "select", alternativeId });
const submit = { type: "submit" };
const graded = (correctAlternativeId) => ({
  type: "graded",
  result: { ok: true, correct: false, correctAlternativeId, resolution: "resolution for " + correctAlternativeId },
});

test("replaces a question's selection and leaves the previous state intact", () => {
  const empty = new Map();
  const first = updateQuestionResponse(empty, "question-a", select("option-1"));
  const updated = updateQuestionResponse(first, "question-a", select("option-2"));

  assert.equal(empty.size, 0);
  assert.deepEqual(first.get("question-a"), { status: "selected", alternativeId: "option-1" });
  assert.deepEqual(updated.get("question-a"), { status: "selected", alternativeId: "option-2" });
});

test("retains separate selections by question ID even when option IDs match", () => {
  const first = updateQuestionResponse(new Map(), "question-a", select("same-option"));
  const second = updateQuestionResponse(first, "question-b", select("same-option"));
  const updated = updateQuestionResponse(second, "question-b", select("different-option"));

  assert.equal(updated.get("question-a").alternativeId, "same-option");
  assert.equal(updated.get("question-b").alternativeId, "different-option");
  assert.equal(updated.get("question-c"), undefined);
});

test("locks the submitted question and associates a late result with its original ID", () => {
  const empty = new Map();
  assert.equal(updateQuestionResponse(empty, "a", submit), empty);
  const selected = updateQuestionResponse(empty, "a", select("a1"));
  const pending = updateQuestionResponse(selected, "a", submit);
  assert.deepEqual(pending.get("a"), { status: "submitting", alternativeId: "a1" });
  assert.equal(updateQuestionResponse(pending, "a", submit), pending);
  assert.equal(updateQuestionResponse(pending, "a", select("a2")), pending);

  const navigated = updateQuestionResponse(pending, "b", select("b1"));
  const completed = updateQuestionResponse(navigated, "a", graded("a2"));
  assert.deepEqual(completed.get("a"), {
    status: "graded", alternativeId: "a1", result: graded("a2").result,
  });
  assert.deepEqual(completed.get("b"), { status: "selected", alternativeId: "b1" });
  assert.equal(updateQuestionResponse(completed, "a", select("a2")), completed);
  assert.equal(updateQuestionResponse(completed, "a", submit), completed);
  const secondPending = updateQuestionResponse(completed, "b", submit);
  const secondCompleted = updateQuestionResponse(secondPending, "b", graded("b1"));
  assert.equal(secondCompleted.get("a").result.resolution, "resolution for a2");
  assert.equal(secondCompleted.get("b").result.resolution, "resolution for b1");
});

test("preserves the selection after either failure and accepts a retry", () => {
  const selected = updateQuestionResponse(new Map(), "a", select("a1"));
  assert.equal(updateQuestionResponse(selected, "a", graded("a2")), selected);
  const pending = updateQuestionResponse(selected, "a", submit);
  for (const reason of ["connection", "validation", "unavailable"]) {
    const failed = updateQuestionResponse(pending, "a", { type: "failed", reason });
    assert.deepEqual(failed.get("a"), { status: "failed", alternativeId: "a1", reason });
    assert.deepEqual(updateQuestionResponse(failed, "a", submit).get("a"), pending.get("a"));
    assert.deepEqual(updateQuestionResponse(failed, "a", select("a2")).get("a"), {
      status: "selected", alternativeId: "a2",
    });
  }
});

test("labels the visual order of alternatives beyond a single alphabet", () => {
  assert.deepEqual([0, 4, 25, 26, 51, 52].map(getAlternativeLabel), [
    "A", "E", "Z", "AA", "AZ", "BA",
  ]);
});
