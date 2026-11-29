"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { createCanvasRenderer } from "./canvas-renderer";
import { observeCanvasSurface } from "./canvas-surface";
import { getStrokeStyle, type ToolSettings } from "./drawing-tools";
import { toDrawingPoint } from "./geometry";
import { startStrokeGesture } from "./stroke-gesture";
import type { Point, StrokeStyle, WhiteboardDraft } from "./whiteboard";
import { getHistoryAvailability, getVisibleStrokes } from "./whiteboard-history";
import type { HistoryAction, HistoryCommand, WhiteboardHistory } from "./whiteboard-history";
import { WhiteboardToolbar } from "./whiteboard-toolbar";

interface WhiteboardCanvasProps {
  draft: Pick<WhiteboardDraft, "questionId" | "size">;
  history: WhiteboardHistory;
  dispatchHistory: (action: HistoryAction) => void;
  settings: ToolSettings;
  onSettingsChange: (settings: ToolSettings) => void;
  fillAvailableSpace?: boolean;
}

function hideEraserCursor(canvas: HTMLCanvasElement, cursor: HTMLDivElement | null) {
  if (cursor) cursor.hidden = true;
  canvas.style.removeProperty("cursor");
}

export function WhiteboardCanvas({ draft, history, dispatchHistory, settings, onSettingsChange, fillAvailableSpace }: WhiteboardCanvasProps) {
  const strokes = useMemo(() => getVisibleStrokes(history), [history]);
  const historyAvailability = getHistoryAvailability(history);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<ReturnType<typeof createCanvasRenderer>>(null);
  const measureSurfaceRef = useRef<ReturnType<typeof observeCanvasSurface>["measure"] | null>(null);
  const strokesRef = useRef(strokes);
  const gestureRef = useRef<(NonNullable<ReturnType<typeof startStrokeGesture>> & { origin: Point }) | null>(null);
  const frameRef = useRef<number | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const style = getStrokeStyle(settings);
  const { width, height } = draft.size;

  const endPreview = useCallback((canvas: HTMLCanvasElement, pointerId: number) => {
    gestureRef.current = null;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    rendererRef.current?.clearPreview();
    hideEraserCursor(canvas, cursorRef.current);
    if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
  }, []);

  const cancelActiveGesture = useCallback(() => {
    const canvas = canvasRef.current;
    const gesture = gestureRef.current;
    if (canvas && gesture?.cancel(gesture.pointerId)) endPreview(canvas, gesture.pointerId);
  }, [endPreview]);

  useLayoutEffect(() => {
    // A controlled history update can also originate outside the toolbar.
    cancelActiveGesture();
    strokesRef.current = strokes;
    rendererRef.current?.paintDraft(strokes);
  }, [strokes, cancelActiveGesture]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const preview = previewRef.current;
    const cursor = cursorRef.current;
    if (!canvas || !preview) return;

    const renderer = createCanvasRenderer(canvas, preview);
    rendererRef.current = renderer;
    const syncTheme = () => {
      const neutral = getComputedStyle(canvas).getPropertyValue("--foreground").trim();
      if (!renderer?.setNeutralColor(neutral)) return;
      renderer.paintDraft(strokesRef.current);
      const gesture = gestureRef.current;
      if (gesture) {
        renderer.clearPreview();
        renderer.paintPreview(gesture.strokes);
      }
    };
    syncTheme();
    const themeObserver = new MutationObserver(syncTheme);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    let reportedAvailability = false;
    const surface = observeCanvasSurface(canvas, { width, height }, (layout) => {
      if (!reportedAvailability) {
        setUnavailable(renderer === null);
        reportedAvailability = true;
      }
      if (!renderer) return;
      cancelActiveGesture();
      hideEraserCursor(canvas, cursor);
      renderer.resize({ width, height }, layout);
      renderer.paintDraft(strokesRef.current);
    });
    measureSurfaceRef.current = surface.measure;

    return () => {
      surface.disconnect();
      measureSurfaceRef.current = null;
      themeObserver.disconnect();
      renderer?.resize({ width, height }, null);
      hideEraserCursor(canvas, cursor);
      const gesture = gestureRef.current;
      gestureRef.current = null;
      if (gesture && canvas.hasPointerCapture(gesture.pointerId)) {
        canvas.releasePointerCapture(gesture.pointerId);
      }
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      rendererRef.current = null;
    };
  }, [draft.questionId, width, height, cancelActiveGesture]);

  function projectPointer(canvas: HTMLCanvasElement) {
    const bounds = canvas.getBoundingClientRect();
    // A pointer event may arrive before ResizeObserver delivers the changed box.
    const fit = measureSurfaceRef.current?.(bounds) ?? null;
    const origin = { x: bounds.left, y: bounds.top };
    const gesture = gestureRef.current;
    // A layout shift can move the board without triggering ResizeObserver.
    if (gesture && Math.max(Math.abs(origin.x - gesture.origin.x), Math.abs(origin.y - gesture.origin.y)) >= 1) {
      cancelActiveGesture();
    }
    const point = (event: { clientX: number; clientY: number }) => ({
      x: event.clientX - origin.x,
      y: event.clientY - origin.y,
    });
    return { fit, origin, point, project: (event: { clientX: number; clientY: number }) =>
      fit && toDrawingPoint(point(event), draft.size, fit) };
  }

  function updateCursor(event: PointerEvent<HTMLCanvasElement>, style: StrokeStyle | null,
    projection: ReturnType<typeof projectPointer>) {
    const cursor = cursorRef.current;
    if (!cursor || !rendererRef.current || style?.tool !== "eraser" || event.pointerType === "touch" ||
        !projection.fit || !projection.project(event)) {
      hideEraserCursor(event.currentTarget, cursor);
      return;
    }
    const { x, y } = projection.point(event);
    const diameter = style.width * projection.fit.scale;
    cursor.style.width = `${diameter}px`;
    cursor.style.height = `${diameter}px`;
    cursor.style.transform = `translate(${x - diameter / 2}px, ${y - diameter / 2}px)`;
    cursor.hidden = false;
    event.currentTarget.style.cursor = "none";
  }

  function schedulePreview() {
    if (frameRef.current !== null) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      const gesture = gestureRef.current;
      if (gesture) rendererRef.current?.paintPreview(gesture.strokes);
    });
  }

  function handleHistoryCommand(command: HistoryCommand) {
    cancelActiveGesture();
    dispatchHistory({ type: command });
  }

  function handleHistoryShortcut(event: KeyboardEvent<HTMLDivElement>) {
    if (!event.ctrlKey || event.altKey || event.metaKey || event.nativeEvent.isComposing) return;
    const key = event.key.toLowerCase();
    const command = key === "z" ? (event.shiftKey ? "redo" : "undo") : key === "y" && !event.shiftKey ? "redo" : null;
    if (!command || !historyAvailability[command]) return;
    event.preventDefault();
    handleHistoryCommand(command);
  }

  function handleDown(event: PointerEvent<HTMLCanvasElement>) {
    if (!rendererRef.current || gestureRef.current || event.button !== 0) return;
    const canvas = event.currentTarget;
    const projection = projectPointer(canvas);
    const gesture = startStrokeGesture(event.pointerId, projection.project(event), style);
    if (!gesture) return;

    try {
      canvas.setPointerCapture(event.pointerId);
    } catch (error) {
      // The pointer may have ended before the browser could capture it.
      if (error instanceof DOMException && error.name === "NotFoundError") return;
      throw error;
    }
    gestureRef.current = { ...gesture, origin: projection.origin };
    updateCursor(event, gesture.style, projection);
    schedulePreview();
  }

  function handleMove(event: PointerEvent<HTMLCanvasElement>) {
    const gesture = gestureRef.current;
    if (gesture && gesture.pointerId !== event.pointerId) return;
    if (!gesture && style?.tool !== "eraser") return;
    const projection = projectPointer(event.currentTarget);
    if (gesture !== gestureRef.current) return;
    updateCursor(event, gesture?.style ?? style, projection);
    if (!gesture) return;
    for (const sample of event.nativeEvent.getCoalescedEvents?.() ?? []) {
      gesture.addPoint(event.pointerId, projection.project(sample));
    }
    // Chorded buttons can release the pen tip or left button via pointermove.
    if ((event.buttons & 1) === 0) {
      handleUp(event);
      return;
    }
    gesture.addPoint(event.pointerId, projection.project(event));
    schedulePreview();
  }

  function handleUp(event: PointerEvent<HTMLCanvasElement>) {
    const gesture = gestureRef.current;
    if (gesture?.pointerId !== event.pointerId) return;
    const projection = projectPointer(event.currentTarget);
    if (gesture !== gestureRef.current) return;
    const strokes = gesture.finish(event.pointerId, projection.project(event));
    endPreview(event.currentTarget, event.pointerId);
    if (strokes) dispatchHistory({ type: "commit", strokes });
    updateCursor(event, style, projection);
  }

  function handleCancel(event: PointerEvent<HTMLCanvasElement>) {
    if (gestureRef.current?.cancel(event.pointerId)) {
      endPreview(event.currentTarget, event.pointerId);
    }
  }

  const aspectRatio = width / height;
  const surface = (
      <div
        className={fillAvailableSpace
          ? "relative overflow-hidden rounded-lg border bg-surface"
          : "relative h-[var(--whiteboard-height,clamp(18rem,57vw,30rem))] min-w-0 overflow-hidden rounded-lg border bg-surface"}
        style={fillAvailableSpace ? { aspectRatio, width: `min(100cqw, calc(100cqh * ${aspectRatio}))` } : undefined}
      >
        <canvas
          ref={canvasRef}
          className="absolute inset-0 block size-full touch-none select-none cursor-crosshair focus-visible:outline-2 focus-visible:-outline-offset-2"
          width={0}
          height={0}
          role="img"
          tabIndex={0}
          aria-label="Lousa de desenho livre. Use o mouse, o toque ou uma caneta digital."
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleCancel}
          onLostPointerCapture={handleCancel}
          onPointerLeave={(event) => {
            if (!gestureRef.current || gestureRef.current.pointerId === event.pointerId) {
              hideEraserCursor(event.currentTarget, cursorRef.current);
            }
          }}
        >
          A lousa precisa de um navegador com suporte a desenho em Canvas.
        </canvas>
        <canvas ref={previewRef} width={0} height={0}
          className="pointer-events-none absolute inset-0 size-full" aria-hidden="true" />
        <div ref={cursorRef} hidden aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 rounded-full border border-foreground ring-1 ring-background" />
        {unavailable && (
          <p role="status" className="absolute inset-0 grid place-items-center p-4 text-center">
            O navegador não conseguiu abrir a lousa.
          </p>
        )}
      </div>
  );

  return (
    <div className={fillAvailableSpace ? "flex min-w-0 flex-1 flex-col gap-2" : "min-w-0 space-y-2"} onKeyDown={handleHistoryShortcut}>
      <WhiteboardToolbar
        settings={settings}
        onChange={(next) => {
          onSettingsChange(next);
          if (!gestureRef.current && canvasRef.current) hideEraserCursor(canvasRef.current, cursorRef.current);
        }}
        historyAvailability={historyAvailability}
        onHistoryCommand={handleHistoryCommand}
        compact={fillAvailableSpace}
      />
      {fillAvailableSpace ? (
        <div className="flex min-h-36 flex-1 items-center justify-center [container-type:size]">{surface}</div>
      ) : surface}
    </div>
  );
}
