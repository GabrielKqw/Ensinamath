"use client";

import { Monitor, Moon, Settings, Sun, X } from "lucide-react";
import { useTheme } from "next-themes";
import { useId, useRef, useState } from "react";

const options = [
  { value: "light", label: "Claro", Icon: Sun },
  { value: "dark", label: "Escuro", Icon: Moon },
  { value: "system", label: "Sistema", Icon: Monitor },
];

export function AppearanceSettings({ triggerClassName }: { triggerClassName: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const { theme, setTheme } = useTheme();

  return (
    <>
      <button
        type="button"
        title="Configurações"
        aria-haspopup="dialog"
        aria-controls={id}
        className={triggerClassName + " cursor-pointer text-muted-foreground hover:bg-accent hover:text-accent-foreground"}
        onClick={() => {
          dialog.current?.showModal();
          setOpen(true);
        }}
      >
        <Settings size={18} className="shrink-0" aria-hidden="true" />
        <span className="group-data-[collapsed=true]/sidebar:sr-only">Configurações</span>
      </button>
      <dialog
        id={id}
        ref={dialog}
        aria-labelledby={id + "-title"}
        className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm rounded-lg border bg-popover p-4 text-popover-foreground backdrop:bg-overlay"
        onClose={() => setOpen(false)}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id={id + "-title"} className="text-lg font-semibold">Configurações</h2>
          <button
            type="button"
            aria-label="Fechar configurações"
            className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            onClick={() => dialog.current?.close()}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {open && (
          <fieldset className="mt-2">
            <legend className="mb-2 text-sm text-muted-foreground">Tema</legend>
            {options.map(({ value, label, Icon }) => (
              <label
                key={value}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 text-sm hover:bg-surface has-checked:bg-accent has-checked:text-accent-foreground"
              >
                <Icon size={18} aria-hidden="true" />
                <span>{label}</span>
                <input
                  type="radio"
                  name={id + "-theme"}
                  value={value}
                  checked={(theme ?? "system") === value}
                  onChange={() => setTheme(value)}
                  className="ml-auto size-4 accent-primary"
                />
              </label>
            ))}
          </fieldset>
        )}
      </dialog>
    </>
  );
}
