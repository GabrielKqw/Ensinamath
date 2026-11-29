import assert from "node:assert/strict";
import test from "node:test";
import { createDailyScratchpad, getScratchpadPresentation, updateDailyScratchpad } from "../src/features/daily-challenge/daily-scratchpad.ts";

const stroke = {
  id: "stroke-1",
  gestureId: "gesture-1",
  points: [{ x: 30, y: 40 }],
  style: { tool: "pen", color: "#3b82f6", width: 4 },
};
const apply = (state, action) => updateDailyScratchpad(state, { questionId: state.questionId, ...action });

test("selects the modal at narrow widths and retains an open desktop panel across the hysteresis band", () => {
  assert.equal(getScratchpadPresentation(939, "modal", true), "modal");
  assert.equal(getScratchpadPresentation(940, "modal", true), "desktop");
  assert.equal(getScratchpadPresentation(925, "desktop", true), "desktop");
  assert.equal(getScratchpadPresentation(925, "desktop", false), "modal");
  assert.equal(getScratchpadPresentation(912, "desktop", true), "desktop");
  assert.equal(getScratchpadPresentation(911, "desktop", true), "modal");
  assert.equal(getScratchpadPresentation(NaN, "desktop", true), "modal");
});

test("opens and closes without recording an operation, preserving the tools and redo branch", () => {
  const initial = createDailyScratchpad("first");
  assert.equal(initial.open, false);
  assert.strictEqual(apply(initial, { type: "close" }), initial);
  let state = apply(initial, { type: "open" });
  const settings = { tool: "eraser", color: "green", weight: "thick" };
  state = apply(state, { type: "settings", settings });
  state = apply(state, { type: "history", action: { type: "commit", strokes: [stroke] } });
  state = apply(state, { type: "history", action: { type: "undo" } });
  const closed = apply(state, { type: "close" });
  assert.equal(closed.open, false);
  assert.strictEqual(closed.history, state.history);
  assert.strictEqual(closed.settings, settings);
  assert.strictEqual(apply(closed, { type: "history", action: { type: "redo" } }), closed);
  const reopened = apply(closed, { type: "open" });
  assert.equal(reopened.open, true);
  assert.strictEqual(reopened.history, state.history);
  assert.strictEqual(apply(reopened, { type: "history", action: { type: "redo" } }).history.operations[0].strokes[0], stroke);
});

test("switching question IDs closes and resets the draft and rejects late actions from the previous question", () => {
  const first = apply(createDailyScratchpad("first"), { type: "open" });
  const drawn = apply(first, { type: "history", action: { type: "commit", strokes: [stroke] } });
  const second = apply(drawn, { type: "question", questionId: "second" });
  assert.deepEqual(second, createDailyScratchpad("second"));
  const openSecond = apply(second, { type: "open" });
  assert.strictEqual(updateDailyScratchpad(openSecond, {
    type: "history", questionId: "first", action: { type: "commit", strokes: [stroke] },
  }), openSecond);
  assert.strictEqual(apply(openSecond, { type: "question" }), openSecond);
  assert.strictEqual(drawn.history.operations[0].strokes[0], stroke);
});
