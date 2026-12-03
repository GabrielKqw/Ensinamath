"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type Dispatch, type ReactNode } from "react";
import { accountReady, accountStorageKey, getAccountProgress, useAccountProgress } from "@/features/account/account-progress";
import { createDailyScratchpad, restoreScratchpad, updateDailyScratchpad } from "../daily-scratchpad";
import { isCurrentWorkDate, localKeys, readLocal, rememberWorkDate, removeLocal, writeLocal } from "../local-storage";
import { timerPrefix } from "../student-progress";
import { observeOfficialStudyDate } from "./use-student-progress";

const prefix = "ensinamath:draft:";

const DailyScratchpadContext = createContext<{
  state: ReturnType<typeof createDailyScratchpad>;
  dispatch: Dispatch<Parameters<typeof updateDailyScratchpad>[1]>;
} | null>(null);

export function useDailyWorkRetention(date?: string) {
  const { profile } = useAccountProgress();
  const owner = profile?.id ?? null;
  useEffect(() => {
    if (!date) return;
    observeOfficialStudyDate(date);
    const latestDate = rememberWorkDate(date);
    for (const kind of [prefix, timerPrefix].map((key) => accountStorageKey(key, owner))) {
      for (const key of localKeys(kind) ?? []) {
        if (key.slice(kind.length, kind.length + 10) < latestDate) removeLocal(key);
      }
    }
  }, [date, owner]);
}

export function DailyScratchpadProvider({ date, challengeId, children }: { date?: string; challengeId?: string; children: ReactNode }) {
  const [state, setState] = useState(createDailyScratchpad);
  const latest = useRef(state);
  const { generation, profile } = useAccountProgress();
  const owner = profile?.id ?? null;
  useDailyWorkRetention(date);

  const dispatch = useCallback((action: Parameters<typeof updateDailyScratchpad>[1]) => {
    const { questionId } = action.opening;
    const current = latest.current;
    if (generation !== getAccountProgress().generation) return;
    const key = date && challengeId && accountReady()
      ? accountStorageKey(prefix + [date, challengeId, questionId].join(":"), owner) : null;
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
  }, [challengeId, date, generation, owner]);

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
