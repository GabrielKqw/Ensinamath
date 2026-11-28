import assert from "node:assert/strict";
import test from "node:test";
import {
  getAlternativeLabel,
  selectAlternative,
} from "../src/features/daily-challenge/question-selection.ts";

test("replaces a question's selection and leaves the previous state intact", () => {
  const empty = new Map();
  const first = selectAlternative(empty, "question-a", "option-1");
  const updated = selectAlternative(first, "question-a", "option-2");

  assert.equal(empty.size, 0);
  assert.deepEqual([...first], [["question-a", "option-1"]]);
  assert.deepEqual([...updated], [["question-a", "option-2"]]);
});

test("retains separate selections by question ID even when option IDs match", () => {
  const first = selectAlternative(new Map(), "question-a", "same-option");
  const second = selectAlternative(first, "question-b", "same-option");
  const updated = selectAlternative(second, "question-b", "different-option");

  assert.equal(updated.get("question-a"), "same-option");
  assert.equal(updated.get("question-b"), "different-option");
  assert.equal(updated.get("question-c"), undefined);
});

test("labels the visual order of alternatives beyond a single alphabet", () => {
  assert.deepEqual([0, 4, 25, 26, 51, 52].map(getAlternativeLabel), [
    "A", "E", "Z", "AA", "AZ", "BA",
  ]);
});
