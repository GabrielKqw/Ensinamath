import assert from "node:assert/strict";
import test from "node:test";
import {
  fitDrawingSurface,
  toDrawingPoint,
  toLogicalPoint,
  toSurfacePoint,
} from "../src/features/whiteboard/geometry.ts";
import { startStrokeGesture } from "../src/features/whiteboard/stroke-gesture.ts";
import { defaultToolSettings, getStrokeStyle } from "../src/features/whiteboard/drawing-tools.ts";

const logicalSize = { width: 800, height: 600 };
const desktopSize = { width: 1200, height: 600 };
const mobileSize = { width: 400, height: 800 };
const defaultPen = getStrokeStyle(defaultToolSettings);

test("resolves tool settings to logical widths and rejects unsupported choices", () => {
  assert.deepEqual(defaultPen, { tool: "pen", color: "#3b82f6", width: 4 });
  assert.deepEqual(getStrokeStyle({ tool: "pen", color: "neutral", weight: "thin" }), {
    tool: "pen", color: "neutral", width: 2,
  });
  assert.deepEqual(getStrokeStyle({ tool: "eraser", color: "red", weight: "thick" }), {
    tool: "eraser", width: 40,
  });
  for (const invalid of [{ tool: "marker" }, { color: "toString" }, { weight: "huge" }]) {
    assert.equal(getStrokeStyle({ ...defaultToolSettings, ...invalid }), null);
  }
});

test("accepts drawing edges and rejects letterboxed margins and invalid coordinates", () => {
  const fit = fitDrawingSurface(logicalSize, mobileSize);
  assert.deepEqual(toDrawingPoint({ x: 100, y: 275 }, logicalSize, fit), { x: 200, y: 50 });
  assert.deepEqual(toDrawingPoint({ x: 400, y: 550 }, logicalSize, fit), { x: 800, y: 600 });
  for (const point of [{ x: 0, y: 249 }, { x: 401, y: 550 }, { x: NaN, y: 300 }]) {
    assert.equal(toDrawingPoint(point, logicalSize, fit), null);
  }
});

test("commits an isolated point once, retaining its ID and default pen style", () => {
  const point = { x: 10, y: 20 };
  const gesture = startStrokeGesture(1, point, defaultPen);
  const id = gesture.strokes[0].id;
  assert.ok(id);
  assert.equal(gesture.finish(2, point), null);
  assert.deepEqual(gesture.finish(1, point), [
    { id, gestureId: gesture.strokes[0].gestureId, points: [point], style: defaultPen },
  ]);
  assert.equal(gesture.finish(1, point), null);
  assert.equal(gesture.cancel(1), false);
});

test("retains point order and final position with independent IDs after reentry", () => {
  const points = [1, 2, 3, 4].map((x) => ({ x, y: x * 2 }));
  const style = getStrokeStyle({ tool: "eraser", color: "green", weight: "thin" });
  const gesture = startStrokeGesture(1, points[0], style);
  gesture.addPoint(2, points[3]);
  gesture.addPoint(1, points[1]);
  gesture.addPoint(1, null);
  gesture.addPoint(1, { x: Infinity, y: 0 });
  style.width = 40;
  gesture.addPoint(1, points[2]);
  const strokes = gesture.finish(1, points[3]);
  assert.deepEqual(strokes.map((stroke) => stroke.points), [points.slice(0, 2), points.slice(2)]);
  assert.equal(new Set(strokes.map((stroke) => stroke.id)).size, 2);
  assert.ok(strokes[0].gestureId);
  assert.equal(strokes[0].gestureId, strokes[1].gestureId);
  assert.deepEqual(strokes.map((stroke) => stroke.style), [
    { tool: "eraser", width: 12 }, { tool: "eraser", width: 12 },
  ]);
});

test("ignores starts outside the board and cannot finalize a canceled gesture", () => {
  const point = { x: 10, y: 20 };
  const eraser = getStrokeStyle({ tool: "eraser", color: "blue", weight: "medium" });
  assert.equal(startStrokeGesture(1, null, eraser), null);
  assert.equal(startStrokeGesture(1, { x: NaN, y: 20 }, eraser), null);
  const gesture = startStrokeGesture(1, point, eraser);
  assert.equal(gesture.cancel(2), false);
  assert.equal(gesture.cancel(1), true);
  assert.equal(gesture.cancel(1), false);
  gesture.addPoint(1, { x: 12, y: 24 });
  assert.equal(gesture.finish(1, point), null);
  assert.deepEqual(gesture.strokes[0].points, [point]);
  assert.deepEqual(startStrokeGesture(1, point, eraser).finish(1, null)[0].points, [point]);
});

test("centers the logical area within both wide and tall surfaces", () => {
  assert.deepEqual(fitDrawingSurface(logicalSize, desktopSize), {
    scale: 1, offset: { x: 200, y: 0 },
  });
  assert.deepEqual(fitDrawingSurface(logicalSize, mobileSize), {
    scale: 0.5, offset: { x: 0, y: 250 },
  });
});

test("uses the same scale on both axes and converts between both coordinate spaces", () => {
  const square = [{ x: 20, y: 30 }, { x: 120, y: 30 }, { x: 20, y: 130 }];
  for (const surface of [desktopSize, mobileSize, { width: 1600, height: 1200 }]) {
    const fit = fitDrawingSurface(logicalSize, surface);
    assert.ok(fit);
    const points = square.map((point) => toSurfacePoint(point, fit));
    const [origin, right, bottom] = points;
    assert.equal(right.x - origin.x, 100 * fit.scale);
    assert.equal(bottom.y - origin.y, 100 * fit.scale);
    assert.equal(right.y, origin.y);
    assert.equal(bottom.x, origin.x);
    assert.deepEqual(points.map((point) => toLogicalPoint(point, fit)), square);
  }
  const mobile = fitDrawingSurface(logicalSize, mobileSize);
  assert.deepEqual(toSurfacePoint({ x: 800, y: 600 }, mobile), { x: 400, y: 550 });
  assert.deepEqual(toLogicalPoint({ x: 0, y: 249 }, mobile), { x: 0, y: -2 });
});

test("rejects non-finite, non-positive and numerically degenerate dimensions", () => {
  for (const invalid of [0, -1, NaN, Infinity, -Infinity]) {
    assert.equal(fitDrawingSurface({ ...logicalSize, width: invalid }, desktopSize), null);
    assert.equal(fitDrawingSurface(logicalSize, { ...desktopSize, height: invalid }), null);
  }
  assert.equal(fitDrawingSurface(logicalSize, { width: Number.MIN_VALUE, height: 1 }), null);
  assert.equal(fitDrawingSurface({ width: Number.MIN_VALUE, height: 2 }, { width: 1, height: 0.5 }), null);
  assert.equal(fitDrawingSurface({ width: 1, height: 1 }, { width: Number.MAX_VALUE, height: 1 }), null);
});

test("rejects invalid points, invalid transforms and non-finite conversion results", () => {
  const fit = fitDrawingSurface(logicalSize, desktopSize);
  const point = { x: 1, y: 2 };
  for (const convert of [toLogicalPoint, toSurfacePoint]) {
    assert.equal(convert({ x: NaN, y: 0 }, fit), null);
    assert.equal(convert({ x: 0, y: Infinity }, fit), null);
    assert.equal(convert(point, { ...fit, scale: 0 }), null);
    assert.equal(convert(point, { ...fit, scale: NaN }), null);
    assert.equal(convert(point, { ...fit, offset: { x: 0, y: Infinity } }), null);
  }
  const origin = { x: 0, y: 0 };
  assert.equal(toSurfacePoint({ x: Number.MAX_VALUE, y: 0 }, { scale: 2, offset: origin }), null);
  assert.equal(toLogicalPoint({ x: Number.MAX_VALUE, y: 0 }, { scale: 0.5, offset: origin }), null);
});

test("serializes a draft with ordered points, stable stroke IDs and both tools", () => {
  /** @satisfies {import("../src/features/whiteboard/whiteboard.ts").WhiteboardDraft} */
  const draft = {
    questionId: "rectangle-cutout",
    size: logicalSize,
    strokes: [
      { id: "stroke-1", style: { tool: "pen", color: "#2563eb", width: 4 }, points: [{ x: 2, y: 7 }, { x: 5, y: 3 }] },
      ...startStrokeGesture(1, { x: 4, y: 4 }, { tool: "eraser", width: 12 }).finish(1, null),
      ...startStrokeGesture(1, { x: 4, y: 4 }, defaultPen).finish(1, null),
    ],
  };
  const restored = JSON.parse(JSON.stringify(draft));
  assert.deepEqual(restored, draft);
  assert.deepEqual(restored.strokes.map(({ style }) => style.tool), ["pen", "eraser", "pen"]);
  assert.equal(restored.strokes[0].gestureId, undefined);
  assert.notEqual(restored.strokes[1].gestureId, restored.strokes[2].gestureId);
  const fit = fitDrawingSurface(restored.size, mobileSize);
  assert.deepEqual(restored.strokes[0].points.map((point) => toSurfacePoint(point, fit)), [
    { x: 1, y: 253.5 }, { x: 2.5, y: 251.5 },
  ]);
});
