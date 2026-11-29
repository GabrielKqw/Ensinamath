import { defaultToolSettings, type ToolSettings } from "../whiteboard/drawing-tools.ts";
import { createWhiteboardHistory, updateWhiteboardHistory } from "../whiteboard/whiteboard-history.ts";
import type { HistoryAction, WhiteboardHistory } from "../whiteboard/whiteboard-history.ts";

interface DailyScratchpad {
  readonly questionId: string;
  readonly open: boolean;
  readonly settings: ToolSettings;
  readonly history: WhiteboardHistory;
}

type ScratchpadAction = { questionId: string } & (
  | { type: "question" | "open" | "close" }
  | { type: "settings"; settings: ToolSettings }
  | { type: "history"; action: HistoryAction }
);

type ScratchpadPresentation = "desktop" | "modal";

export function getScratchpadPresentation(
  width: number,
  previous: ScratchpadPresentation,
  open: boolean,
): ScratchpadPresentation {
  // Keep a margin at entry so a vertical scrollbar cannot immediately flip the mode.
  const minimum = open && previous === "desktop" ? 448 + 432 + 32 : 940;
  return Number.isFinite(width) && width >= minimum ? "desktop" : "modal";
}

export function createDailyScratchpad(questionId: string): DailyScratchpad {
  return { questionId, open: false, settings: defaultToolSettings, history: createWhiteboardHistory() };
}

export function updateDailyScratchpad(state: DailyScratchpad, action: ScratchpadAction): DailyScratchpad {
  if (action.type === "question") {
    return state.questionId === action.questionId ? state : createDailyScratchpad(action.questionId);
  }
  if (state.questionId !== action.questionId) return state;
  if (action.type === "open" || action.type === "close") {
    const open = action.type === "open";
    return state.open === open ? state : { ...state, open };
  }
  if (!state.open) return state;
  if (action.type === "settings") return { ...state, settings: action.settings };
  if (action.type === "history") {
    const history = updateWhiteboardHistory(state.history, action.action);
    return history === state.history ? state : { ...state, history };
  }
  return state;
}
