"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { getAccountProgress } from "@/features/account/account-progress";
import { isCurrentWorkDate, readLocal, writeLocal } from "../local-storage";
import { createQuestionClock, readTimerState, type TimerState } from "../question-timer";

const activeTimers = new Map<string, () => number | null>();
const unsavedTimers = new Map<string, TimerState>();

function loadTimer(key: string) {
  return unsavedTimers.get(key) ?? readTimerState(readLocal(key));
}

export function elapsedForGrade(key: string) {
  return activeTimers.get(key)?.() ?? loadTimer(key)?.elapsedMs ?? null;
}

export function QuestionTimer({ storageKey, generation, date, graded, submitting, finalMs }: {
  storageKey: string;
  generation: number;
  date: string;
  graded: boolean;
  submitting: boolean;
  finalMs: number | null;
}) {
  const controls = useRef<{ toggle: () => void; reset: () => void } | null>(null);
  const [display, setDisplay] = useState<TimerState | null>(null);
  const visibleTime = graded ? finalMs : display?.elapsedMs;

  useLayoutEffect(() => {
    if (graded) return;
    const previous = loadTimer(storageKey);
    let clock = createQuestionClock(previous?.elapsedMs ?? 0);
    let enabled = previous !== null;
    let running = previous?.running ?? false;
    let lastSaved = previous;
    let pageActive = true;
    const visible = () => !submitting && pageActive && document.visibilityState === "visible";
    const elapsed = () => clock.elapsed(performance.now());

    function restoreLatest() {
      const saved = loadTimer(storageKey);
      if (!saved || (saved.elapsedMs === lastSaved?.elapsedMs && saved.running === lastSaved.running)) return;
      clock = createQuestionClock(saved.elapsedMs);
      enabled = true;
      running = saved.running;
      lastSaved = saved;
      if (visible() && running) clock.start(performance.now());
      setDisplay(saved);
    }

    function checkpoint(render = true) {
      if (!enabled) {
        if (render) setDisplay(null);
        return;
      }
      const value = { elapsedMs: elapsed(), running };
      if (render) setDisplay(value);
      if (lastSaved?.elapsedMs === value.elapsedMs && lastSaved.running === value.running) return;
      if (getAccountProgress().generation !== generation || !isCurrentWorkDate(date)) {
        unsavedTimers.delete(storageKey);
        return;
      }
      if (writeLocal(storageKey, value)) unsavedTimers.delete(storageKey);
      else unsavedTimers.set(storageKey, value);
      lastSaved = value;
    }

    function sync() {
      const now = performance.now();
      if (visible() && running) clock.start(now);
      else clock.pause(now);
      checkpoint();
    }

    const onVisibility = () => {
      if (visible()) restoreLatest();
      sync();
    };
    const onStorage = ({ key }: StorageEvent) => {
      if (key === storageKey) restoreLatest();
    };
    const suspend = () => { pageActive = false; sync(); };
    const resume = () => { pageActive = true; onVisibility(); };
    controls.current = {
      toggle() {
        restoreLatest();
        enabled = true;
        running = !running;
        sync();
      },
      reset() {
        restoreLatest();
        clock.reset();
        sync();
      },
    };
    activeTimers.set(storageKey, () => enabled ? elapsed() : null);
    sync();

    const interval = window.setInterval(() => {
      if (visible() && running) checkpoint();
    }, 1000);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("storage", onStorage);
    window.addEventListener("pagehide", suspend);
    window.addEventListener("pageshow", resume);

    return () => {
      clock.pause(performance.now());
      checkpoint(false);
      activeTimers.delete(storageKey);
      controls.current = null;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pagehide", suspend);
      window.removeEventListener("pageshow", resume);
    };
  }, [date, generation, graded, storageKey, submitting]);

  const seconds = Math.floor((visibleTime ?? 0) / 1000);
  const formatted = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  if (graded && finalMs === null) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground" aria-label="Cronômetro da questão" role="group">
      {visibleTime != null && <span className="tabular-nums">Tempo {formatted}</span>}
      {!graded && (
        <button type="button" className="min-h-11 cursor-pointer underline underline-offset-4 hover:text-foreground"
          disabled={submitting} onClick={() => controls.current?.toggle()}>
          {display ? (display.running ? "Pausar cronômetro" : "Retomar cronômetro") : "Iniciar cronômetro"}
        </button>
      )}
      {!graded && display && (
        <button type="button" className="min-h-11 cursor-pointer underline underline-offset-4 hover:text-foreground"
          disabled={submitting} aria-label="Zerar cronômetro" onClick={() => controls.current?.reset()}>Zerar</button>
      )}
    </div>
  );
}

