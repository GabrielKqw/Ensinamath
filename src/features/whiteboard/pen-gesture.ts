import type { Point, Stroke } from "./whiteboard";

const penStyle = { tool: "pen", color: "#3b82f6", width: 4 } as const;

type PenStroke = Stroke & { points: [Point, ...Point[]]; style: typeof penStyle };

function isDrawingPoint(point: Point | null): point is Point {
  return point !== null && Number.isFinite(point.x) && Number.isFinite(point.y);
}

export function startPenGesture(pointerId: number, point: Point | null) {
  if (!isDrawingPoint(point)) return null;

  const strokes: PenStroke[] = [];
  let current: PenStroke | null = null;
  let active = true;

  function addPoint(id: number, point: Point | null) {
    if (!active || id !== pointerId) return;
    if (!isDrawingPoint(point)) {
      current = null;
    } else if (!current) {
      current = {
        id: crypto.getRandomValues(new Uint32Array(4)).join("-"),
        style: penStyle,
        points: [point],
      };
      strokes.push(current);
    } else {
      const last = current.points.at(-1);
      if (last?.x !== point.x || last.y !== point.y) current.points.push(point);
    }
  }

  function cancel(id: number) {
    if (!active || id !== pointerId) return false;
    active = false;
    return true;
  }

  addPoint(pointerId, point);
  return {
    pointerId,
    strokes: strokes as readonly Stroke[],
    addPoint,
    cancel,
    finish(id: number, point: Point | null): readonly Stroke[] | null {
      if (!active || id !== pointerId) return null;
      addPoint(id, point);
      cancel(id);
      return strokes;
    },
  };
}
