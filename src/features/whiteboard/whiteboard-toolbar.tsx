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
}

const buttonClass =
  "grid size-11 shrink-0 cursor-pointer place-items-center rounded-md border border-transparent text-muted-foreground enabled:hover:bg-accent enabled:hover:text-accent-foreground aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:text-accent-foreground focus-visible:-outline-offset-2 motion-safe:transition-colors";

export function WhiteboardToolbar({ settings, onChange, historyAvailability, onHistoryCommand }: WhiteboardToolbarProps) {
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md border bg-surface p-1"
      role="group" aria-label="Ferramentas da lousa">
      <div className="flex flex-wrap items-center gap-1">
        <div className="flex" role="group" aria-label="Ferramenta ativa">
          <button type="button" className={buttonClass} title="Caneta" aria-label="Caneta"
            aria-pressed={settings.tool === "pen"} onClick={() => onChange({ ...settings, tool: "pen" })}>
            <Pencil className="size-[1.125rem]" aria-hidden="true" />
          </button>
          <button type="button" className={buttonClass} title="Borracha" aria-label="Borracha"
            aria-pressed={settings.tool === "eraser"} onClick={() => onChange({ ...settings, tool: "eraser" })}>
            <Eraser className="size-[1.125rem]" aria-hidden="true" />
          </button>
        </div>
        <div className="flex border-s ps-1" role="group" aria-label="Cor da caneta">
          {colors.map(([color, label]) => (
            <button key={color} type="button" className={buttonClass} title={label} aria-label={label}
              aria-pressed={settings.color === color} onClick={() => onChange({ ...settings, color })}>
              <span aria-hidden="true" className="size-3.5 rounded-full ring-1 ring-foreground/25" style={{
                backgroundColor: penColors[color] === neutralPenColor ? "var(--foreground)" : penColors[color],
              }} />
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <div className="flex" role="group" aria-label="Espessura">
          {weights.map(([weight, label, line]) => (
            <button key={weight} type="button" className={buttonClass} title={label} aria-label={label}
              aria-pressed={settings.weight === weight} onClick={() => onChange({ ...settings, weight })}>
              <span aria-hidden="true" className={`w-5 rounded-full bg-current ${line}`} />
            </button>
          ))}
        </div>
        <div className="flex border-s ps-1" role="group" aria-label="Histórico do rascunho">
          {historyButtons.map(({ command, label, Icon, shortcuts }) => (
            <button key={command} type="button" title={label} aria-label={label}
              aria-keyshortcuts={shortcuts}
              className={buttonClass + " disabled:cursor-default disabled:opacity-45" +
                (command === "clear" ? " enabled:hover:text-destructive" : "")}
              disabled={!historyAvailability[command]} onClick={() => onHistoryCommand(command)}>
              <Icon className="size-[1.125rem]" aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
