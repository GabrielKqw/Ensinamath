import assert from "node:assert/strict";
import test from "node:test";
import { hasTableShape } from "../src/components/content/table-shape.ts";

test("accepts rectangular tables and preserves formulas, zero and empty cells", () => {
  assert.equal(hasTableShape(["", "Valor"], [["\\(x\\)", "0"], ["\\(x^2\\)", ""]]), true);
  assert.equal(hasTableShape(["Valor"], []), true);
});

test("rejects missing columns, mismatched rows and cells outside the model", () => {
  assert.equal(hasTableShape([], []), false);
  assert.equal(hasTableShape(["A", "B"], [["1"]]), false);
  assert.equal(hasTableShape(["A"], [["1", "2"]]), false);
  assert.equal(hasTableShape(["A"], [[null]]), false);
  assert.equal(hasTableShape(["A"], [null]), false);
  assert.equal(hasTableShape(["A"], null), false);
  assert.equal(hasTableShape(null, []), false);
});
