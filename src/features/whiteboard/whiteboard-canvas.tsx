"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";
import { createCanvasRenderer } from "./canvas-renderer";
import { fitDrawingSurface, toDrawingPoint } from "./geometry";
import { startPenGesture } from "./pen-gesture";
import type { Stroke, WhiteboardDraft } from "./whiteboard";

interface WhiteboardCanvasProps {
  draft: WhiteboardDraft;
  onCommit: (strokes: readonly Stroke[]) => void;
}

export function WhiteboardCanvas({ draft, onCommit }: WhiteboardCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<ReturnType<typeof createCanvasRenderer>>(null);
  const strokesRef = useRef(draft.strokes);
  const gestureRef = useRef<ReturnType<typeof startPenGesture>>(null);
  const frameRef = useRef<number | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const { width, height } = draft.size;

  useLayoutEffect(() => {
    strokesRef.current = draft.strokes;
    rendererRef.current?.paintDraft(draft.strokes);
  }, [draft.strokes]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const preview = previewRef.current;
    if (!canvas || !preview) return;

    const renderer = createCanvasRenderer(canvas, preview);
    rendererRef.current = renderer;
    const observer = new ResizeObserver(([entry]) => {
      setUnavailable(renderer === null);
      if (!renderer) return;
      const gesture = gestureRef.current;
      gesture?.addPoint(gesture.pointerId, null);
      renderer.resize({ width, height }, entry.contentRect, window.devicePixelRatio);
      renderer.paintDraft(strokesRef.current);
      if (gesture) renderer.paintPreview(gesture.strokes);
    });
    observer.observe(canvas);

    return () => {
      observer.disconnect();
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
    return (event: { clientX: number; clientY: number }) => fit && toDrawingPoint({
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top,
    }, draft.size, fit);
  }

  function schedulePreview() {
    if (frameRef.current !== null) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      const gesture = gestureRef.current;
      if (gesture) rendererRef.current?.paintPreview(gesture.strokes);
    });
  }

  function endPreview(canvas: HTMLCanvasElement, pointerId: number) {
    gestureRef.current = null;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    rendererRef.current?.clearPreview();
    if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
  }

  function handleDown(event: PointerEvent<HTMLCanvasElement>) {
    if (!rendererRef.current || gestureRef.current || event.button !== 0) return;
    const canvas = event.currentTarget;
    const gesture = startPenGesture(event.pointerId, projectPointer(canvas)(event));
    if (!gesture) return;

    try {
      canvas.setPointerCapture(event.pointerId);
    } catch (error) {
      // The pointer may have ended before the browser could capture it.
      if (error instanceof DOMException && error.name === "NotFoundError") return;
      throw error;
    }
    gestureRef.current = gesture;
    schedulePreview();
  }

  function handleMove(event: PointerEvent<HTMLCanvasElement>) {
    const gesture = gestureRef.current;
    if (gesture?.pointerId !== event.pointerId) return;
    const project = projectPointer(event.currentTarget);
    for (const sample of event.nativeEvent.getCoalescedEvents?.() ?? []) {
      gesture.addPoint(event.pointerId, project(sample));
    }
    // Chorded buttons can release the pen tip or left button via pointermove.
    if ((event.buttons & 1) === 0) {
      handleUp(event);
      return;
    }
    gesture.addPoint(event.pointerId, project(event));
    schedulePreview();
  }

  function handleUp(event: PointerEvent<HTMLCanvasElement>) {
    const gesture = gestureRef.current;
    if (gesture?.pointerId !== event.pointerId) return;
    const strokes = gesture.finish(event.pointerId, projectPointer(event.currentTarget)(event));
    endPreview(event.currentTarget, event.pointerId);
    if (strokes) onCommit(strokes);
  }

  function handleCancel(event: PointerEvent<HTMLCanvasElement>) {
    if (gestureRef.current?.cancel(event.pointerId)) {
      endPreview(event.currentTarget, event.pointerId);
    }
  }

  return (
    <div className="relative h-[clamp(18rem,57vw,30rem)] min-w-0 overflow-hidden rounded-lg border bg-surface">
      <canvas
        ref={canvasRef}
        className="block size-full touch-none select-none cursor-crosshair"
        role="img"
        aria-label="Lousa de desenho livre. Use o mouse, o toque ou uma caneta digital."
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleCancel}
        onLostPointerCapture={handleCancel}
      >
        A lousa precisa de um navegador com suporte a desenho em Canvas.
      </canvas>
      <canvas ref={previewRef} className="pointer-events-none absolute inset-0 size-full" aria-hidden="true" />
      {unavailable && (
        <p role="status" className="absolute inset-0 grid place-items-center p-4 text-center">
          O navegador não conseguiu abrir a lousa.
        </p>
      )}
    </div>
  );
}
