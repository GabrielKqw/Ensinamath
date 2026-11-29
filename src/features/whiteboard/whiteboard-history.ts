import type { Stroke } from "./whiteboard";

type Operation = { readonly type: "draw"; readonly strokes: readonly Stroke[] } | { readonly type: "clear" };

export interface WhiteboardHistory {
  readonly operations: readonly Operation[];
  // Operations before the cursor are applied, and those after it are available to redo.
  readonly cursor: number;
}

export type HistoryCommand = "undo" | "redo" | "clear";
export type HistoryAction = { type: HistoryCommand } | { type: "commit"; strokes: readonly Stroke[] };

export function createWhiteboardHistory(strokes: readonly Stroke[] = []): WhiteboardHistory {
  const operations: Operation[] = [];
  let group: Stroke[] | null = null;

  // A gesture commits contiguous segments. Each legacy stroke is already a complete operation.
  for (const stroke of strokes) {
    if (stroke.gestureId !== undefined && group && stroke.gestureId === group[0].gestureId) {
      group.push(stroke);
    } else {
      group = [stroke];
      operations.push({ type: "draw", strokes: group });
    }
  }

  return { operations, cursor: operations.length };
}

export function getHistoryAvailability({ operations, cursor }: WhiteboardHistory): Record<HistoryCommand, boolean> {
  return {
    undo: cursor > 0,
    redo: cursor < operations.length,
    // Clearing acts on operations even when an eraser has already removed every visible pixel.
    clear: operations[cursor - 1]?.type === "draw",
  };
}

export function updateWhiteboardHistory(history: WhiteboardHistory, action: HistoryAction): WhiteboardHistory {
  const { operations, cursor } = history;
  const available = getHistoryAvailability(history);
  switch (action.type) {
    case "undo":
      return available.undo ? { operations, cursor: cursor - 1 } : history;
    case "redo":
      return available.redo ? { operations, cursor: cursor + 1 } : history;
    case "clear":
      if (!available.clear) return history;
      return { operations: [...operations.slice(0, cursor), { type: "clear" }], cursor: cursor + 1 };
    case "commit": {
      const first = action.strokes[0];
      const last = operations[cursor - 1];
      if (!first || (last?.type === "draw" && last.strokes[0].id === first.id)) return history;
      return {
        operations: [...operations.slice(0, cursor), { type: "draw", strokes: action.strokes }],
        cursor: cursor + 1,
      };
    }
  }
}

export function getVisibleStrokes({ operations, cursor }: WhiteboardHistory): readonly Stroke[] {
  let first = cursor;
  while (first > 0 && operations[first - 1].type === "draw") first--;

  const strokes: Stroke[] = [];
  for (let index = first; index < cursor; index++) {
    const operation = operations[index];
    if (operation.type === "draw") {
      for (const stroke of operation.strokes) strokes.push(stroke);
    }
  }
  return strokes;
}
