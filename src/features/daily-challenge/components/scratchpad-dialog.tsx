"use client";

import { ArrowLeft } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";

export function ScratchpadDialog({ id, onDismiss, children }: {
  id: string;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => { dialog.close(); };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      id={id}
      data-scratchpad-dialog=""
      data-scratchpad-view=""
      aria-labelledby={titleId}
      className="fixed inset-0 m-0 h-dvh max-h-none w-dvw max-w-none overflow-y-auto overscroll-contain border-0 bg-background p-0 text-foreground"
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
    >
      <div className="flex h-full flex-col gap-2 pt-[max(0.5rem,env(safe-area-inset-top,0px))] pr-[max(0.75rem,env(safe-area-inset-right,0px))] pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] pl-[max(0.75rem,env(safe-area-inset-left,0px))]">
        <header className="flex shrink-0 items-center justify-between gap-2 border-b">
          <button
            type="button"
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:-outline-offset-2 motion-safe:transition-colors"
            onClick={onDismiss}
          >
            <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
            Voltar à questão
          </button>
          <h2 id={titleId} className="pr-2 text-base font-semibold tracking-tight">Rascunho</h2>
        </header>
        {children}
      </div>
    </dialog>
  );
}
