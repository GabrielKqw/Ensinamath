import assert from "node:assert/strict";
import test from "node:test";
import {
  createWhiteboardHistory,
  getHistoryAvailability,
  getVisibleStrokes,
  updateWhiteboardHistory,
} from "../src/features/whiteboard/whiteboard-history.ts";
import { startStrokeGesture } from "../src/features/whiteboard/stroke-gesture.ts";

const point = Object.freeze({ x: 10, y: 10 });
const pen = Object.freeze({ tool: "pen", color: "neutral", width: 4 });
const eraser = Object.freeze({ tool: "eraser", width: 24 });
const mark = (id, style = pen) => Object.freeze({ id, style, points: Object.freeze([point]) });
const apply = (state, type) => updateWhiteboardHistory(state, { type });
const commit = (state, ...strokes) => updateWhiteboardHistory(state, { type: "commit", strokes });

test("empty operations and canceled gestures leave the history untouched", () => {
  const empty = createWhiteboardHistory();
  assert.deepEqual(getVisibleStrokes(empty), []);
  assert.deepEqual(getHistoryAvailability(empty), { undo: false, redo: false, clear: false });
  for (const command of ["undo", "redo", "clear"]) assert.strictEqual(apply(empty, command), empty);
  assert.strictEqual(commit(empty), empty);

  const gesture = startStrokeGesture(1, point, eraser);
  gesture.cancel(1);
  assert.equal(gesture.finish(1, point), null);
  assert.deepEqual(empty, { operations: [], cursor: 0 });
});

test("legacy strokes undo individually and contiguous segments undo and redo as a single gesture", () => {
  const first = mark("old-1");
  const second = mark("old-2");
  const gesture = startStrokeGesture(1, point, pen);
  gesture.addPoint(1, null);
  const segments = gesture.finish(1, { x: 20, y: 30 });
  const source = Object.freeze([first, second, ...segments]);
  const initial = createWhiteboardHistory(source);
  assert.equal(initial.operations.length, 3);
  const undone = apply(initial, "undo");
  assert.deepEqual(getVisibleStrokes(undone), [first, second]);
  assert.deepEqual(getVisibleStrokes(apply(undone, "undo")), [first]);
  const restored = getVisibleStrokes(apply(undone, "redo"));
  assert.deepEqual(restored, source);
  assert.strictEqual(restored[2], segments[0]);
  assert.strictEqual(restored[2].points, segments[0].points);
  assert.deepEqual(commit(createWhiteboardHistory([first, second]), ...segments), initial);
});

test("undo and redo preserve erasure order and new marks discard the redo branch", () => {
  const before = mark("before");
  const wipe = mark("wipe", eraser);
  const after = mark("after");
  const original = commit(commit(createWhiteboardHistory([before]), wipe), after);
  Object.freeze(original.operations);
  Object.freeze(original);
  const afterWipe = apply(original, "undo");
  const beforeWipe = apply(afterWipe, "undo");
  assert.deepEqual(getVisibleStrokes(beforeWipe), [before]);
  assert.deepEqual(getVisibleStrokes(apply(beforeWipe, "redo")), [before, wipe]);
  assert.deepEqual(getVisibleStrokes(apply(apply(beforeWipe, "redo"), "redo")), [before, wipe, after]);
  assert.strictEqual(afterWipe.operations, original.operations);

  const replacement = mark("replacement");
  const branched = commit(beforeWipe, replacement);
  assert.deepEqual(getVisibleStrokes(branched), [before, replacement]);
  assert.strictEqual(apply(branched, "redo"), branched);
  assert.strictEqual(commit(branched, replacement), branched);
  assert.deepEqual(getVisibleStrokes(original), [before, wipe, after]);
});

test("clear is reversible, even after a full erasure, and the timeline survives serialization", () => {
  const before = mark("before");
  const wipe = mark("wipe", eraser);
  const active = commit(createWhiteboardHistory([before]), wipe);
  assert.equal(getHistoryAvailability(active).clear, true);
  const cleared = apply(active, "clear");
  assert.deepEqual(getVisibleStrokes(cleared), []);
  assert.strictEqual(apply(cleared, "clear"), cleared);
  assert.deepEqual(getHistoryAvailability(cleared), { undo: true, redo: false, clear: false });
  const later = mark("later");
  const withLater = commit(cleared, later);
  assert.deepEqual(getVisibleStrokes(withLater), [later]);
  const undone = apply(apply(withLater, "undo"), "undo");
  assert.deepEqual(getVisibleStrokes(undone), [before, wipe]);
  const restored = JSON.parse(JSON.stringify({ questionId: "question", size: { width: 800, height: 600 }, history: undone }));
  assert.deepEqual(getVisibleStrokes(restored.history), [before, wipe]);
  assert.deepEqual(getVisibleStrokes(apply(restored.history, "redo")), []);
  assert.deepEqual(getVisibleStrokes(apply(apply(restored.history, "redo"), "redo")), [later]);
  assert.strictEqual(getVisibleStrokes(undone)[0], before);
});
