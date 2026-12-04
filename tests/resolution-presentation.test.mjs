import assert from "node:assert/strict";
import test from "node:test";
import { getResolutionBlocks } from "../src/features/daily-challenge/components/resolution-presentation.ts";

const text = (value) => ({ kind: "text", text: value });
const indication = text("Alternativa B.");
const argument = text("A alternativa A conta o caso de igualdade, que deve ser excluído.");

test("suppresses only a standalone final indication that matches the official answer", () => {
  const earlierReference = text("Alternativa B.");
  const equation = { kind: "math", latex: "x^2=4" };
  const table = { kind: "table", headers: ["x"], rows: [["2"]] };
  const image = { kind: "image", assetId: "asset", alt: "Gráfico" };
  const explanation = [earlierReference, argument, equation, table, image];
  const original = Object.freeze([...explanation, indication]);
  const visible = getResolutionBlocks(original, "B");

  assert.deepEqual(visible, explanation);
  assert.ok(visible.every((block, index) => block === original[index]));
  assert.equal(original.at(-1), indication);
});

test("preserves a conflicting label, a reference in the argument, and absent or ambiguous indications", () => {
  for (const [blocks, official] of [
    [[argument, indication], "A"],
    [[argument, indication], ""],
    [[indication, argument], "B"],
    [[argument], "B"],
    [[argument, text("Alternativa B. Ela contém as duas raízes.")], "B"],
    [[argument, text("Alternativa correta: B.")], "B"],
    [[argument, text("Alternativa B.\n")], "B"],
    [[indication], "B"],
    [[text(" "), { kind: "math", latex: " " }, indication], "B"],
  ]) {
    assert.equal(getResolutionBlocks(blocks, official), blocks);
  }
});
