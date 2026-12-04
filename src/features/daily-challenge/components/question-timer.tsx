"use client";

import { Pause, Play, RotateCcw } from "lucide-react";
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
  const second = seconds % 60;
  const running = display?.running ?? false;
  const buttonText = running ? "Pausar" : display ? "Retomar" : "Iniciar";
  const ToggleIcon = running ? Pause : Play;
  const status = graded ? (finalMs === null ? "Sem tempo medido" : "Tempo final")
    : submitting ? "Aguardando correção" : running ? "Em andamento" : display ? "Em pausa" : "Pronto para iniciar";
  const buttonClass = "inline-flex size-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-sm border border-input text-xs font-medium hover:border-primary hover:text-primary disabled:cursor-default disabled:opacity-50 motion-safe:transition-colors min-[1000px]:w-auto min-[1000px]:px-3";

  return (
    <div className="challenge-timer rounded-sm border" aria-label="Cronômetro da questão" role="group">
      <div className="challenge-timer-dial relative shrink-0">
        <svg aria-hidden="true" viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 size-full -rotate-90">
          <circle cx="50" cy="50" r="46" fill="none" strokeWidth="2.5" className="stroke-border" />
          {second > 0 && (
            <circle cx="50" cy="50" r="46" pathLength="60" fill="none" strokeWidth="2.5" strokeLinecap="round"
              strokeDasharray="60" strokeDashoffset={60 - second}
              className={"stroke-primary" + (second > 1 ? " motion-safe:transition-[stroke-dashoffset] motion-safe:duration-200" : "")} />
          )}
        </svg>
        <span className="challenge-timer-value font-display font-bold tabular-nums">
          <span className="sr-only">Tempo </span>{graded && finalMs === null ? "—" : formatted}
        </span>
      </div>
      <div className="challenge-timer-heading min-w-0">
        <p className="text-sm leading-tight font-semibold">Cronômetro</p>
        <p className="mt-1 text-xs leading-tight text-muted-foreground">{status}</p>
      </div>
      {!graded && (
        <div className="flex shrink-0 gap-1">
          <button type="button" className={buttonClass} aria-label={buttonText + " cronômetro"}
            disabled={submitting} onClick={() => controls.current?.toggle()}>
            <ToggleIcon className="size-4" aria-hidden="true" />
            <span className="challenge-timer-button-label">{buttonText}</span>
          </button>
          {display && (
            <button type="button" className={buttonClass} aria-label="Zerar cronômetro"
              disabled={submitting} onClick={() => controls.current?.reset()}>
              <RotateCcw className="size-4" aria-hidden="true" />
              <span className="challenge-timer-button-label">Zerar</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

