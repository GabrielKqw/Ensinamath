import type { Point, Stroke, StrokeStyle } from "./whiteboard";

type ActiveStroke = Stroke & { points: [Point, ...Point[]] };

function isDrawingPoint(point: Point | null): point is Point {
  return point !== null && Number.isFinite(point.x) && Number.isFinite(point.y);
}

export function startStrokeGesture(pointerId: number, point: Point | null, style: StrokeStyle | null) {
  if (!isDrawingPoint(point) || !style) return null;

  const gestureId = crypto.getRandomValues(new Uint32Array(4)).join("-");
  const capturedStyle: StrokeStyle = { ...style };
  const strokes: ActiveStroke[] = [];
  let current: ActiveStroke | null = null;
  let active = true;

  function addPoint(id: number, point: Point | null) {
    if (!active || id !== pointerId) return;
    if (!isDrawingPoint(point)) {
      current = null;
    } else if (!current) {
      current = {
        id: `${gestureId}:${strokes.length}`,
        gestureId,
        style: capturedStyle,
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
    style: capturedStyle,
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
