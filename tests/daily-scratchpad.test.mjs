import assert from "node:assert/strict";
import test from "node:test";
import { createDailyScratchpad, getScratchpadPresentation, restoreScratchpad, updateDailyScratchpad } from "../src/features/daily-challenge/daily-scratchpad.ts";

const stroke = {
  id: "stroke-1",
  gestureId: "gesture-1",
  points: [{ x: 30, y: 40 }],
  style: { tool: "pen", color: "#3b82f6", width: 4 },
};

test("selects the modal at narrow widths and retains an open desktop panel across the hysteresis band", () => {
  assert.equal(getScratchpadPresentation(939, "modal", true), "modal");
  assert.equal(getScratchpadPresentation(940, "modal", true), "desktop");
  assert.equal(getScratchpadPresentation(925, "desktop", true), "desktop");
  assert.equal(getScratchpadPresentation(925, "desktop", false), "modal");
  assert.equal(getScratchpadPresentation(912, "desktop", true), "desktop");
  assert.equal(getScratchpadPresentation(911, "desktop", true), "modal");
  assert.equal(getScratchpadPresentation(NaN, "desktop", true), "modal");
});

const settings = { tool: "eraser", color: "green", weight: "thick" };
const apply = (state, opening, action) => updateDailyScratchpad(state, { opening, ...action });
const history = (state, opening, action) => apply(state, opening, { type: "history", action });

test("restores saved tool settings and a redo operation, and rejects malformed draft data", () => {
  const saved = { settings, history: { cursor: 0, operations: [{ type: "draw", strokes: [stroke] }] } };
  const opening = { questionId: "current-item" };
  const draft = apply(createDailyScratchpad(), opening, { type: "open", saved: restoreScratchpad(saved) }).drafts.get(opening.questionId);
  assert.deepEqual(draft.history, saved.history);
  assert.deepEqual(draft.settings, settings);
  assert.equal(restoreScratchpad({ ...saved, history: { ...saved.history, cursor: 8 } }), undefined);
  assert.equal(restoreScratchpad({ ...saved, settings: { ...settings, color: "unknown" } }), undefined);
});

test("creates drafts on demand and reopens with the same logical size, tools and redo branch", () => {
  const initial = createDailyScratchpad();
  const opening = { questionId: "first" };
  assert.equal(initial.opening, null);
  assert.equal(initial.drafts.size, 0);
  assert.strictEqual(apply(initial, opening, { type: "close" }), initial);

  let state = apply(initial, opening, { type: "open" });
  assert.deepEqual(state.drafts.get("first").size, { width: 800, height: 600 });
  state = apply(state, opening, { type: "settings", settings });
  state = history(state, opening, { type: "commit", strokes: [stroke] });
  state = history(state, opening, { type: "undo" });
  const closed = apply(state, opening, { type: "close" });
  assert.equal(closed.opening, null);
  assert.strictEqual(closed.drafts, state.drafts);
  assert.strictEqual(closed.drafts.get("first").settings, settings);
  assert.strictEqual(history(closed, opening, { type: "redo" }), closed);

  const newOpening = { questionId: "first" };
  const reopened = apply(closed, newOpening, { type: "open" });
  assert.strictEqual(reopened.opening, newOpening);
  assert.strictEqual(reopened.drafts, state.drafts);
  const redone = history(reopened, newOpening, { type: "redo" });
  assert.equal(redone.drafts.get("first").history.cursor, 1);
  assert.strictEqual(redone.drafts.get("first").history.operations[0].strokes[0], stroke);
});

test("isolates tools and histories by ID even when the difficulty is the same", () => {
  const questions = [{ id: "first", difficulty: "easy" }, { id: "second", difficulty: "easy" }];
  const [first, second] = questions.map(({ id }) => ({ questionId: id }));
  const penCommit = { type: "commit", strokes: [stroke] };
  const eraser = { ...stroke, id: "eraser", style: { tool: "eraser", width: 24 } };
  let state = apply(createDailyScratchpad(), first, { type: "open" });
  state = history(state, first, penCommit);
  assert.strictEqual(history(state, first, penCommit), state);
  state = history(state, first, { type: "commit", strokes: [eraser] });
  state = history(state, first, { type: "clear" });
  state = history(state, first, { type: "undo" });
  state = apply(state, first, { type: "settings", settings });
  const firstDraft = state.drafts.get("first");
  const firstMap = state.drafts;

  state = apply(apply(state, first, { type: "close" }), second, { type: "open" });
  const secondDraft = state.drafts.get("second");
  assert.deepEqual(secondDraft.history, { cursor: 0, operations: [] });
  assert.equal(secondDraft.settings.tool, "pen");
  assert.equal(firstMap.has("second"), false);
  state = history(state, second, penCommit);
  state = history(state, second, { type: "undo" });

  const newFirst = { ...first };
  state = apply(apply(state, second, { type: "close" }), newFirst, { type: "open" });
  assert.strictEqual(state.drafts.get("first"), firstDraft);
  state = history(state, newFirst, { type: "redo" });
  assert.equal(state.drafts.get("first").history.cursor, 3);
  assert.equal(state.drafts.get("first").history.operations[2].type, "clear");
  state = history(state, newFirst, { type: "undo" });
  state = history(state, newFirst, { type: "commit", strokes: [{ ...stroke, id: "replacement" }] });
  assert.equal(state.drafts.get("first").history.operations[2].strokes[0].id, "replacement");
  assert.equal(state.drafts.get("second").history.cursor, 0);
  assert.equal(state.drafts.get("second").history.operations.length, 1);
  assert.strictEqual(firstDraft.history.operations[1].strokes[0], eraser);
  assert.equal(firstDraft.history.cursor, 2);
  assert.equal(secondDraft.history.cursor, 0);
});

test("ignores callbacks from another question and from previous openings of the same question", () => {
  const first = { questionId: "first" };
  const second = { questionId: "second" };
  let state = apply(createDailyScratchpad(), first, { type: "open" });
  state = apply(apply(state, first, { type: "close" }), second, { type: "open" });
  assert.strictEqual(history(state, first, { type: "commit", strokes: [stroke] }), state);
  state = apply(apply(state, second, { type: "close" }), { ...first }, { type: "open" });
  assert.strictEqual(apply(state, first, { type: "settings", settings }), state);
  assert.strictEqual(apply(state, first, { type: "close" }), state);
  assert.strictEqual(history(state, { questionId: "missing" }, { type: "clear" }), state);
});
