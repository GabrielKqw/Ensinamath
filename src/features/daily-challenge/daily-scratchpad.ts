import { defaultToolSettings, penColors, type ToolSettings } from "../whiteboard/drawing-tools.ts";
import { createWhiteboardHistory, updateWhiteboardHistory } from "../whiteboard/whiteboard-history.ts";
import type { HistoryAction, WhiteboardHistory } from "../whiteboard/whiteboard-history.ts";
import type { Stroke, WhiteboardDraft } from "../whiteboard/whiteboard.ts";
import { localObject } from "./local-storage.ts";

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
  | { type: "open"; saved?: Pick<Draft, "history" | "settings"> }
  | { type: "close" }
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
        settings: action.saved?.settings ?? { ...defaultToolSettings },
        history: action.saved?.history ?? createWhiteboardHistory(),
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

function validStroke(raw: unknown): raw is Stroke {
  const stroke = localObject(raw);
  const style = localObject(stroke?.style);
  return !!stroke && typeof stroke.id === "string" &&
    (stroke.gestureId === undefined || typeof stroke.gestureId === "string") &&
    !!style && typeof style.width === "number" && Number.isFinite(style.width) && style.width > 0 &&
    (style.tool === "eraser" || (style.tool === "pen" && Object.values(penColors).some((color) => color === style.color))) &&
    Array.isArray(stroke.points) && stroke.points.length > 0 && stroke.points.every((raw: unknown) => {
      const point = localObject(raw);
      return !!point && Number.isFinite(point.x) && Number.isFinite(point.y);
    });
}

export function restoreScratchpad(raw: unknown): Pick<Draft, "history" | "settings"> | undefined {
  const draft = localObject(raw);
  const settings = localObject(draft?.settings);
  const history = localObject(draft?.history);
  if (!settings || !history || typeof settings.color !== "string" ||
      (settings.tool !== "pen" && settings.tool !== "eraser") ||
      (settings.weight !== "thin" && settings.weight !== "medium" && settings.weight !== "thick") ||
      !Object.hasOwn(penColors, settings.color)) return;
  const tools: ToolSettings = { tool: settings.tool, color: settings.color as ToolSettings["color"], weight: settings.weight };
  if (typeof history.cursor !== "number" || !Number.isSafeInteger(history.cursor) ||
      !Array.isArray(history.operations) || history.cursor < 0 || history.cursor > history.operations.length) return;

  const operations: WhiteboardHistory["operations"][number][] = [];
  for (const raw of history.operations as unknown[]) {
    const operation = localObject(raw);
    if (operation?.type === "clear") operations.push({ type: "clear" });
    else if (operation?.type === "draw" && Array.isArray(operation.strokes) &&
        operation.strokes.length && operation.strokes.every(validStroke)) {
      operations.push({ type: "draw", strokes: operation.strokes });
    } else return;
  }
  return { settings: tools, history: { operations, cursor: history.cursor } };
}
