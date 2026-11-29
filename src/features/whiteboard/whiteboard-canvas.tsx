"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { createCanvasRenderer } from "./canvas-renderer";
import { defaultToolSettings, getStrokeStyle } from "./drawing-tools";
import { fitDrawingSurface, toDrawingPoint } from "./geometry";
import { startStrokeGesture } from "./stroke-gesture";
import type { StrokeStyle, WhiteboardDraft } from "./whiteboard";
import { getHistoryAvailability, getVisibleStrokes } from "./whiteboard-history";
import type { HistoryAction, HistoryCommand, WhiteboardHistory } from "./whiteboard-history";
import { WhiteboardToolbar } from "./whiteboard-toolbar";

interface WhiteboardCanvasProps {
  draft: Pick<WhiteboardDraft, "questionId" | "size">;
  history: WhiteboardHistory;
  dispatchHistory: (action: HistoryAction) => void;
}

function hideEraserCursor(canvas: HTMLCanvasElement, cursor: HTMLDivElement | null) {
  if (cursor) cursor.hidden = true;
  canvas.style.removeProperty("cursor");
}

export function WhiteboardCanvas({ draft, history, dispatchHistory }: WhiteboardCanvasProps) {
  const strokes = useMemo(() => getVisibleStrokes(history), [history]);
  const historyAvailability = getHistoryAvailability(history);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<ReturnType<typeof createCanvasRenderer>>(null);
  const strokesRef = useRef(strokes);
  const gestureRef = useRef<ReturnType<typeof startStrokeGesture>>(null);
  const frameRef = useRef<number | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [settings, setSettings] = useState(defaultToolSettings);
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
    const observer = new ResizeObserver(([entry]) => {
      setUnavailable(renderer === null);
      if (!renderer) return;
      hideEraserCursor(canvas, cursor);
      const gesture = gestureRef.current;
      gesture?.addPoint(gesture.pointerId, null);
      renderer.resize({ width, height }, entry.contentRect, window.devicePixelRatio);
      renderer.paintDraft(strokesRef.current);
      if (gesture) renderer.paintPreview(gesture.strokes);
    });
    observer.observe(canvas);

    return () => {
      observer.disconnect();
      themeObserver.disconnect();
      renderer?.clearPreview();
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
  }, [draft.questionId, width, height]);

  function projectPointer(canvas: HTMLCanvasElement) {
    const bounds = canvas.getBoundingClientRect();
    const fit = fitDrawingSurface(draft.size, bounds);
    const point = (event: { clientX: number; clientY: number }) => ({
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top,
    });
    return { fit, point, project: (event: { clientX: number; clientY: number }) =>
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
    gestureRef.current = gesture;
    updateCursor(event, gesture.style, projection);
    schedulePreview();
  }

  function handleMove(event: PointerEvent<HTMLCanvasElement>) {
    const gesture = gestureRef.current;
    if (gesture && gesture.pointerId !== event.pointerId) return;
    if (!gesture && style?.tool !== "eraser") return;
    const projection = projectPointer(event.currentTarget);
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

  return (
    <div className="min-w-0 space-y-2" onKeyDown={handleHistoryShortcut}>
      <WhiteboardToolbar
        settings={settings}
        onChange={(next) => {
          setSettings(next);
          if (!gestureRef.current && canvasRef.current) hideEraserCursor(canvasRef.current, cursorRef.current);
        }}
        historyAvailability={historyAvailability}
        onHistoryCommand={handleHistoryCommand}
      />
      <div className="relative h-[clamp(18rem,57vw,30rem)] min-w-0 overflow-hidden rounded-lg border bg-surface">
        <canvas
          ref={canvasRef}
          className="block size-full touch-none select-none cursor-crosshair focus-visible:outline-2 focus-visible:-outline-offset-2"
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
        <canvas ref={previewRef} className="pointer-events-none absolute inset-0 size-full" aria-hidden="true" />
        <div ref={cursorRef} hidden aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 rounded-full border border-foreground ring-1 ring-background" />
        {unavailable && (
          <p role="status" className="absolute inset-0 grid place-items-center p-4 text-center">
            O navegador não conseguiu abrir a lousa.
          </p>
        )}
      </div>
    </div>
  );
}
