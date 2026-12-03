import { localObject } from "./local-storage.ts";
import { isElapsedMs } from "./student-progress.ts";

export type TimerState = { elapsedMs: number; running: boolean };

export function readTimerState(raw: unknown): TimerState | null {
  const value = localObject(raw);
  if (!value || !isElapsedMs(value.elapsedMs) || typeof value.running !== "boolean") return null;
  return { elapsedMs: value.elapsedMs, running: value.running };
}

export function createQuestionClock(previousMs: number) {
  let accumulated = previousMs;
  let startedAt: number | null = null;
  const elapsed = (now: number) => Math.min(Number.MAX_SAFE_INTEGER,
    accumulated + (startedAt === null ? 0 : Math.max(0, Math.floor(now - startedAt))));
  return {
    elapsed,
    start(now: number) { startedAt ??= now; },
    reset() {
      accumulated = 0;
      startedAt = null;
    },
    pause(now: number) {
      accumulated = elapsed(now);
      startedAt = null;
    },
  };
}

