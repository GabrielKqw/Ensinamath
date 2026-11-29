"use client";

import { createContext, useContext, useReducer, type Dispatch, type ReactNode } from "react";
import { createDailyScratchpad, updateDailyScratchpad } from "../daily-scratchpad";

const DailyScratchpadContext = createContext<{
  state: ReturnType<typeof createDailyScratchpad>;
  dispatch: Dispatch<Parameters<typeof updateDailyScratchpad>[1]>;
} | null>(null);

export function DailyScratchpadProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(updateDailyScratchpad, undefined, createDailyScratchpad);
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
