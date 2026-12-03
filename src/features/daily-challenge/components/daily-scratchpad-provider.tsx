"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type Dispatch, type ReactNode } from "react";
import { createDailyScratchpad, restoreScratchpad, updateDailyScratchpad } from "../daily-scratchpad";
import { isCurrentWorkDate, localKeys, readLocal, rememberWorkDate, removeLocal, writeLocal } from "../local-storage";
import { timerPrefix } from "../student-progress";

const prefix = "ensinamath:draft:";

const DailyScratchpadContext = createContext<{
  state: ReturnType<typeof createDailyScratchpad>;
  dispatch: Dispatch<Parameters<typeof updateDailyScratchpad>[1]>;
} | null>(null);

export function useDailyWorkRetention(date?: string) {
  useEffect(() => {
    if (!date) return;
    const latestDate = rememberWorkDate(date);
    for (const kind of [prefix, timerPrefix]) {
      for (const key of localKeys(kind) ?? []) {
        if (key.slice(kind.length, kind.length + 10) < latestDate) removeLocal(key);
      }
    }
  }, [date]);
}

export function DailyScratchpadProvider({ date, challengeId, children }: { date?: string; challengeId?: string; children: ReactNode }) {
  const [state, setState] = useState(createDailyScratchpad);
  const latest = useRef(state);
  useDailyWorkRetention(date);

  const dispatch = useCallback((action: Parameters<typeof updateDailyScratchpad>[1]) => {
    const { questionId } = action.opening;
    const current = latest.current;
    const key = date && challengeId ? prefix + [date, challengeId, questionId].join(":") : null;
    const next = updateDailyScratchpad(current, action.type === "open" && key && !current.drafts.has(questionId)
      ? { ...action, saved: restoreScratchpad(readLocal(key)) }
      : action);
    if (next === current) return;
    latest.current = next;
    setState(next);
    const draft = next.drafts.get(questionId);
    if (date && key && draft && (action.type === "history" || action.type === "settings") && isCurrentWorkDate(date)) {
      writeLocal(key, { history: draft.history, settings: draft.settings });
    }
  }, [challengeId, date]);

  return (
    <DailyScratchpadContext.Provider value={{ state, dispatch }}>
      {children}
    </DailyScratchpadContext.Provider>
  );
}

export function useDailyScratchpad() {
  const context = useContext(DailyScratchpadContext);
  if (!context) throw new Error("Daily scratchpads require a DailyScratchpadProvider.");
  return context;
}
