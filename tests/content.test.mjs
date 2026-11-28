import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { resolveContentImage } from "../src/components/content/content-image-assets.ts";
import { hasTableShape } from "../src/components/content/table-shape.ts";

test("resolves the registered local figure with its intrinsic dimensions", () => {
  const src = "/content/figures/right-triangle.svg";
  const image = resolveContentImage(src);
  assert.deepEqual(image, { src, width: 360, height: 180 });
  const svg = readFileSync(new URL("../public" + src, import.meta.url), "utf8");
  assert.match(svg, new RegExp('viewBox="0 0 ' + image.width + " " + image.height + '"'));
});

test("rejects missing figures, external URLs, protocols and modified local paths", () => {
  for (const src of [
    "",
    "/content/figures/missing.svg",
    "https://example.invalid/right-triangle.svg",
    "//example.invalid/right-triangle.svg",
    "data:image/svg+xml,test",
    "javascript:void(0)",
    "/content/figures/../figures/right-triangle.svg",
    "/content/figures/%72ight-triangle.svg",
    "/content/figures/right-triangle.svg?redirect=other",
    "\\content\\figures\\right-triangle.svg",
  ]) {
    assert.equal(resolveContentImage(src), null);
  }
});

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
