"use client";

import { Eraser, Pencil } from "lucide-react";
import { neutralPenColor, penColors } from "./drawing-tools";
import type { ToolSettings } from "./drawing-tools";

const buttonClass = "relative inline-flex min-h-10 min-w-10 items-center justify-center gap-1.5 rounded-md border border-transparent px-2 text-sm hover:bg-accent aria-pressed:border-foreground aria-pressed:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2";
const colors = [
  ["neutral", "Neutro"], ["blue", "Azul"], ["red", "Vermelho"], ["green", "Verde"],
] as const;
const weights = [
  ["thin", "Fina", "h-px"], ["medium", "Média", "h-0.5"], ["thick", "Grossa", "h-1"],
] as const;

interface WhiteboardToolbarProps {
  settings: ToolSettings;
  onChange: (settings: ToolSettings) => void;
}

export function WhiteboardToolbar({ settings, onChange }: WhiteboardToolbarProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2" role="group" aria-label="Ferramentas da lousa">
      <div className="flex gap-1" role="group" aria-label="Ferramenta ativa">
        <button type="button" className={buttonClass} title="Caneta" aria-label="Caneta"
          aria-pressed={settings.tool === "pen"} onClick={() => onChange({ ...settings, tool: "pen" })}>
          <Pencil className="size-4" aria-hidden="true" />
        </button>
        <button type="button" className={buttonClass} title="Borracha" aria-label="Borracha"
          aria-pressed={settings.tool === "eraser"} onClick={() => onChange({ ...settings, tool: "eraser" })}>
          <Eraser className="size-4" aria-hidden="true" />
        </button>
      </div>
      <div className="flex flex-wrap gap-1" role="group" aria-label="Cor da caneta">
        {colors.map(([color, label]) => (
          <button key={color} type="button" className={buttonClass} title={label} aria-label={label}
            aria-pressed={settings.color === color} onClick={() => onChange({ ...settings, color })}>
            <span aria-hidden="true" className="size-4 rounded-full" style={{
              backgroundColor: penColors[color] === neutralPenColor ? "var(--foreground)" : penColors[color],
            }} />
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1" role="group" aria-label="Espessura">
        {weights.map(([weight, label, line]) => (
          <button key={weight} type="button" className={buttonClass}
            aria-pressed={settings.weight === weight} onClick={() => onChange({ ...settings, weight })}>
            <span aria-hidden="true" className={`w-3 rounded-full bg-current ${line}`} />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
