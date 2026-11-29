import { neutralPenColor } from "./drawing-tools";
import type { CanvasLayout } from "./geometry";
import type { Size, Stroke, StrokeStyle } from "./whiteboard";

function paintStroke(context: CanvasRenderingContext2D, clip: Path2D, stroke: Stroke, neutral: string, from = 0) {
  const { points, style } = stroke;
  if (!Number.isFinite(style.width) || style.width <= 0 ||
      from >= points.length) return;

  const color = style.tool === "eraser" ? "#000" : style.color === neutralPenColor ? neutral : style.color;
  context.save();
  context.clip(clip);
  context.globalCompositeOperation = style.tool === "eraser" ? "destination-out" : "source-over";
  context.beginPath();
  if (points.length === 1) {
    const { x, y } = points[0];
    context.fillStyle = color;
    context.arc(x, y, style.width / 2, 0, 2 * Math.PI);
    context.fill();
  } else {
    const first = points[Math.max(0, from - 1)];
    context.moveTo(first.x, first.y);
    for (let index = Math.max(1, from); index < points.length; index++) {
      const { x, y } = points[index];
      context.lineTo(x, y);
    }
    context.strokeStyle = color;
    context.lineWidth = style.width;
    context.stroke();
  }
  context.restore();
}

export function createCanvasRenderer(canvas: HTMLCanvasElement, preview: HTMLCanvasElement) {
  const drawing = canvas.getContext("2d");
  const overlay = preview.getContext("2d");
  if (!drawing || !overlay) return null;

  let clip: Path2D | null = null;
  let painted: readonly Stroke[] = [];
  let neutral = "#0f172a";
  let previewTool: StrokeStyle["tool"] | null = null;
  let previewIndex = 0;
  let previewPoints = 0;

  function clear(context: CanvasRenderingContext2D) {
    context.save();
    context.resetTransform();
    context.clearRect(0, 0, context.canvas.width, context.canvas.height);
    context.restore();
  }

  const clearPreview = () => {
    if (!previewTool) return;
    clear(overlay);
    if (previewTool === "eraser") canvas.style.removeProperty("opacity");
    previewTool = null;
    previewIndex = 0;
    previewPoints = 0;
  };

  return {
    resize(logical: Size, layout: CanvasLayout | null) {
      clearPreview();
      const { width, height } = layout?.pixels ?? { width: 0, height: 0 };
      clip = layout ? new Path2D() : null;
      clip?.rect(0, 0, logical.width, logical.height);
      painted = [];

      for (const context of [drawing, overlay]) {
        const bitmap = context.canvas;
        if (bitmap.width === width && bitmap.height === height) {
          clear(context);
        } else {
          // Shrink first to keep intermediate buffers within the same pixel budget.
          if (width < bitmap.width) bitmap.width = width;
          if (height !== bitmap.height) bitmap.height = height;
          if (width > bitmap.width) bitmap.width = width;
        }
        if (!layout) continue;

        const { scale, offset } = layout.transform;
        context.setTransform(scale.x, 0, 0, scale.y, offset.x, offset.y);
        context.lineCap = "round";
        context.lineJoin = "round";
      }
    },
    setNeutralColor(color: string) {
      if (!color || color === neutral) return false;
      neutral = color;
      if (painted.some(({ style }) => style.tool === "pen" && style.color === neutralPenColor)) {
        clear(drawing);
        painted = [];
      }
      return true;
    },
    paintDraft(strokes: readonly Stroke[]) {
      if (!clip || strokes === painted) return false;
      if (strokes.length < painted.length || painted.some((stroke, index) => stroke !== strokes[index])) {
        clear(drawing);
        painted = [];
      }
      for (let index = painted.length; index < strokes.length; index++) {
        const stroke = strokes[index];
        if (stroke.points.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))) {
          paintStroke(drawing, clip, stroke, neutral);
        }
      }
      painted = strokes;
      return true;
    },
    paintPreview(strokes: readonly Stroke[]) {
      if (!clip || strokes.length === 0) return;
      if (!previewTool) {
        previewTool = strokes[0].style.tool;
        if (previewTool === "eraser") {
          // Use the existing overlay as a scratch copy so cancel can reveal the original.
          overlay.save();
          overlay.resetTransform();
          overlay.drawImage(canvas, 0, 0);
          overlay.restore();
          canvas.style.opacity = "0";
        }
      }
      for (let index = previewIndex; index < strokes.length; index++) {
        const stroke = strokes[index];
        paintStroke(overlay, clip, stroke, neutral, index === previewIndex ? previewPoints : 0);
      }
      previewIndex = strokes.length - 1;
      previewPoints = strokes[previewIndex].points.length;
    },
    clearPreview,
  };
}
