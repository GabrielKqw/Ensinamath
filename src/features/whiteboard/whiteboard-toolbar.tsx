"use client";

import { Eraser, Pencil, Redo2, Trash2, Undo2 } from "lucide-react";
import { neutralPenColor, penColors } from "./drawing-tools";
import type { ToolSettings } from "./drawing-tools";
import type { HistoryCommand } from "./whiteboard-history";

const colors = [
  ["neutral", "Neutro"], ["blue", "Azul"], ["red", "Vermelho"], ["green", "Verde"],
] as const;
const weights = [
  ["thin", "Fina", "h-px"], ["medium", "Média", "h-0.5"], ["thick", "Grossa", "h-1"],
] as const;
const historyButtons = [
  { command: "undo", label: "Desfazer", Icon: Undo2, shortcuts: "Control+Z" },
  { command: "redo", label: "Refazer", Icon: Redo2, shortcuts: "Control+Shift+Z Control+Y" },
  { command: "clear", label: "Limpar rascunho", Icon: Trash2, shortcuts: undefined },
] as const;

interface WhiteboardToolbarProps {
  settings: ToolSettings;
  onChange: (settings: ToolSettings) => void;
  historyAvailability: Record<HistoryCommand, boolean>;
  onHistoryCommand: (command: HistoryCommand) => void;
  compact?: boolean;
}

export function WhiteboardToolbar({ settings, onChange, historyAvailability, onHistoryCommand, compact }: WhiteboardToolbarProps) {
  const buttonClass = "relative inline-flex items-center justify-center gap-1.5 rounded-md border border-transparent px-2 text-sm hover:bg-accent aria-pressed:border-foreground aria-pressed:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 " + (compact ? "min-h-11 min-w-11" : "min-h-10 min-w-10");
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2" role="group" aria-label="Ferramentas da lousa">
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
          <button key={weight} type="button" className={buttonClass} title={label}
            aria-pressed={settings.weight === weight} onClick={() => onChange({ ...settings, weight })}>
            <span aria-hidden="true" className={`${compact ? "w-5" : "w-3"} rounded-full bg-current ${line}`} />
            <span className={compact ? "sr-only" : undefined}>{label}</span>
          </button>
        ))}
      </div>
      <div className="flex gap-1" role="group" aria-label="Histórico do rascunho">
        {historyButtons.map(({ command, label, Icon, shortcuts }) => (
          <button key={command} type="button" title={label} aria-label={label}
            aria-keyshortcuts={shortcuts}
            className={buttonClass + " disabled:text-muted-foreground disabled:hover:bg-transparent"}
            disabled={!historyAvailability[command]} onClick={() => onHistoryCommand(command)}>
            <Icon className="size-4" aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  );
}
