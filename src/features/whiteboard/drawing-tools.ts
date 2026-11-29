import type { StrokeStyle } from "./whiteboard";

export const neutralPenColor = "neutral";

export const penColors = {
  neutral: neutralPenColor,
  blue: "#3b82f6",
  red: "#ef4444",
  green: "#16a34a",
} as const;

const toolWidths = {
  pen: { thin: 2, medium: 4, thick: 8 },
  eraser: { thin: 12, medium: 24, thick: 40 },
} as const;

export interface ToolSettings {
  readonly tool: StrokeStyle["tool"];
  readonly color: keyof typeof penColors;
  readonly weight: keyof typeof toolWidths.pen;
}

export const defaultToolSettings: ToolSettings = { tool: "pen", color: "blue", weight: "medium" };

export function getStrokeStyle({ tool, color, weight }: ToolSettings): StrokeStyle | null {
  if (!Object.hasOwn(toolWidths, tool) || !Object.hasOwn(toolWidths[tool], weight) ||
      !Object.hasOwn(penColors, color)) return null;

  const width = toolWidths[tool][weight];
  return tool === "pen" ? { tool, color: penColors[color], width } : { tool, width };
}
