import { fitDrawingSurface } from "./geometry";
import type { Size, Stroke } from "./whiteboard";

function paintStroke(context: CanvasRenderingContext2D, stroke: Stroke, from = 0) {
  const { points, style } = stroke;
  if (style.tool !== "pen" || !Number.isFinite(style.width) || style.width <= 0 ||
      from >= points.length) return;

  context.beginPath();
  if (points.length === 1) {
    const { x, y } = points[0];
    context.fillStyle = style.color;
    context.arc(x, y, style.width / 2, 0, 2 * Math.PI);
    context.fill();
    return;
  }

  const first = points[Math.max(0, from - 1)];
  context.moveTo(first.x, first.y);
  for (let index = Math.max(1, from); index < points.length; index++) {
    const { x, y } = points[index];
    context.lineTo(x, y);
  }
  context.strokeStyle = style.color;
  context.lineWidth = style.width;
  context.stroke();
}

export function createCanvasRenderer(canvas: HTMLCanvasElement, preview: HTMLCanvasElement) {
  const drawing = canvas.getContext("2d");
  const overlay = preview.getContext("2d");
  if (!drawing || !overlay) return null;

  let clip: Path2D | null = null;
  let painted: readonly Stroke[] = [];
  let previewIndex = 0;
  let previewPoints = 0;

  function clear(context: CanvasRenderingContext2D) {
    context.save();
    context.resetTransform();
    context.clearRect(0, 0, context.canvas.width, context.canvas.height);
    context.restore();
  }

  return {
    resize(logical: Size, surface: Size, pixelRatio: number) {
      const fit = fitDrawingSurface(logical, surface);
      const ratio = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
      const width = Math.round(surface.width * ratio);
      const height = Math.round(surface.height * ratio);
      clip = null;
      if (fit && width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height)) {
        clip = new Path2D();
        clip.rect(0, 0, logical.width, logical.height);
      }
      painted = [];
      previewIndex = 0;
      previewPoints = 0;

      for (const context of [drawing, overlay]) {
        context.canvas.width = clip ? width : 0;
        context.canvas.height = clip ? height : 0;
        if (!fit || !clip) continue;

        const xRatio = width / surface.width;
        const yRatio = height / surface.height;
        context.setTransform(fit.scale * xRatio, 0, 0, fit.scale * yRatio,
          fit.offset.x * xRatio, fit.offset.y * yRatio);
        context.lineCap = "round";
        context.lineJoin = "round";
      }
    },
    paintDraft(strokes: readonly Stroke[]) {
      if (!clip || strokes === painted) return;
      if (strokes.length < painted.length || painted.some((stroke, index) => stroke !== strokes[index])) {
        clear(drawing);
        painted = [];
      }
      drawing.save();
      drawing.clip(clip);
      for (let index = painted.length; index < strokes.length; index++) {
        const stroke = strokes[index];
        if (stroke.points.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))) {
          paintStroke(drawing, stroke);
        }
      }
      drawing.restore();
      painted = strokes;
    },
    paintPreview(strokes: readonly Stroke[]) {
      if (!clip) return;
      overlay.save();
      overlay.clip(clip);
      for (let index = previewIndex; index < strokes.length; index++) {
        const stroke = strokes[index];
        paintStroke(overlay, stroke, index === previewIndex ? previewPoints : 0);
      }
      overlay.restore();
      previewIndex = strokes.length - 1;
      previewPoints = strokes[previewIndex].points.length;
    },
    clearPreview() {
      clear(overlay);
      previewIndex = 0;
      previewPoints = 0;
    },
  };
}
