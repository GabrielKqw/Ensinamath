import { defaultToolSettings, type ToolSettings } from "../whiteboard/drawing-tools.ts";
import { createWhiteboardHistory, updateWhiteboardHistory } from "../whiteboard/whiteboard-history.ts";
import type { HistoryAction, WhiteboardHistory } from "../whiteboard/whiteboard-history.ts";
import type { WhiteboardDraft } from "../whiteboard/whiteboard.ts";

interface Draft extends Pick<WhiteboardDraft, "questionId" | "size"> {
  readonly settings: ToolSettings;
  readonly history: WhiteboardHistory;
}

interface Opening {
  readonly questionId: string;
}

interface DailyScratchpad {
  readonly drafts: ReadonlyMap<string, Draft>;
  readonly opening: Opening | null;
}

type ScratchpadAction = { opening: Opening } & (
  | { type: "open" | "close" }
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

export function createDailyScratchpad(): DailyScratchpad {
  return { drafts: new Map(), opening: null };
}

export function updateDailyScratchpad(state: DailyScratchpad, action: ScratchpadAction): DailyScratchpad {
  const { opening } = action;
  const { questionId } = opening;
  const draft = state.drafts.get(questionId);

  if (action.type === "open") {
    if (state.opening?.questionId === questionId) return state;
    if (draft) return { ...state, opening };
    return {
      opening,
      drafts: new Map(state.drafts).set(questionId, {
        questionId,
        size: { width: 800, height: 600 },
        settings: { ...defaultToolSettings },
        history: createWhiteboardHistory(),
      }),
    };
  }

  // Each opening has its own identity, even when reopening the same question.
  if (state.opening !== opening) return state;
  if (action.type === "close") return { ...state, opening: null };
  if (!draft) return state;

  if (action.type === "settings") {
    return { ...state, drafts: new Map(state.drafts).set(questionId, { ...draft, settings: action.settings }) };
  }
  if (action.type === "history") {
    const history = updateWhiteboardHistory(draft.history, action.action);
    if (history === draft.history) return state;
    return { ...state, drafts: new Map(state.drafts).set(questionId, { ...draft, history }) };
  }

  return state;
}
