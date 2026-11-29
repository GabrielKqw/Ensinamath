"use client";

import { NotebookPen, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useId, useLayoutEffect, useReducer, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createDailyScratchpad, updateDailyScratchpad } from "../daily-scratchpad";

const WhiteboardCanvas = dynamic(
  () => import("@/features/whiteboard/whiteboard-canvas").then((module) => module.WhiteboardCanvas),
  { loading: () => <p role="status" className="py-4 text-sm text-muted-foreground">Carregando rascunho…</p> },
);

const minWidthToOpen = 940;
// Keep a margin at entry so a vertical scrollbar cannot immediately close the panel.
const minWidthToStayOpen = 448 + 432 + 32;
const draftSize = { width: 800, height: 600 };

function focusCurrentDifficulty(workspace: HTMLDivElement | null) {
  workspace?.querySelector<HTMLAnchorElement>('nav a[aria-current="page"]')?.focus();
}

export function DailyChallengeWorkspace({ questionId, intro, navigation, children }: {
  questionId: string;
  intro: ReactNode;
  navigation: ReactNode;
  children: ReactNode;
}) {
  const workspaceRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const openButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const lastFocusInPanel = useRef(false);
  const panelId = useId();
  const [fits, setFits] = useState(false);
  const [scratchpad, dispatch] = useReducer(updateDailyScratchpad, questionId, createDailyScratchpad);
  if (scratchpad.questionId !== questionId) dispatch({ type: "question", questionId });
  const open = fits && scratchpad.open && scratchpad.questionId === questionId;

  useLayoutEffect(() => {
    const workspace = workspaceRef.current;
    if (!workspace) return;
    let previousFit: boolean | undefined;
    const observer = new ResizeObserver(([entry]) => {
      const fits = entry.contentRect.width >= (open ? minWidthToStayOpen : minWidthToOpen);
      if (fits === previousFit) return;
      previousFit = fits;
      if (!fits) {
        const active = document.activeElement;
        if (active === openButtonRef.current || panelRef.current?.contains(active)) {
          focusCurrentDifficulty(workspace);
        }
        dispatch({ type: "close", questionId });
      }
      setFits(fits);
    });
    observer.observe(workspace);
    return () => observer.disconnect();
  }, [questionId, open]);

  useLayoutEffect(() => {
    if (open) closeButtonRef.current?.focus();
  }, [open]);

  useLayoutEffect(() => {
    if (lastFocusInPanel.current && document.activeElement === document.body) {
      focusCurrentDifficulty(workspaceRef.current);
    }
    lastFocusInPanel.current = false;
  }, [questionId]);

  return (
    <div
      ref={workspaceRef}
      data-daily-workspace=""
      onFocusCapture={(event) => { lastFocusInPanel.current = panelRef.current?.contains(event.target) ?? false; }}
    >
      <div className={open ? "mx-auto max-w-7xl" : "mx-auto max-w-176"}>
        {intro}
        <div className="mt-6 flex items-center justify-between gap-3 border-b border-border">
          {navigation}
          {fits && (
            <button
              ref={openButtonRef}
              type="button"
              aria-label={open ? "Ocultar rascunho" : "Abrir rascunho"}
              aria-expanded={open}
              aria-controls={panelId}
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px]"
              onClick={() => dispatch({ type: open ? "close" : "open", questionId })}
            >
              <NotebookPen className="size-4" aria-hidden="true" />
              Rascunho
            </button>
          )}
        </div>
        <div className={open ? "grid grid-cols-[minmax(448px,1fr)_minmax(432px,1fr)] gap-[32px]" : undefined}>
          <div className="min-w-0">{children}</div>
          <section
            ref={panelRef}
            id={panelId}
            hidden={!open}
            aria-label="Rascunho"
            className="mt-6 min-w-0 self-start space-y-2 [--whiteboard-height:clamp(16rem,52dvh,28rem)] [@media(min-height:760px)]:sticky [@media(min-height:760px)]:top-18"
          >
            {open && (
              <>
                <header className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold tracking-tight">Rascunho</h2>
                  <button
                    ref={closeButtonRef}
                    type="button"
                    aria-label="Fechar rascunho"
                    title="Fechar rascunho"
                    className="grid size-11 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
                    onClick={() => {
                      openButtonRef.current?.focus();
                      dispatch({ type: "close", questionId });
                    }}
                  >
                    <X className="size-5" aria-hidden="true" />
                  </button>
                </header>
                <WhiteboardCanvas
                  draft={{ questionId, size: draftSize }}
                  history={scratchpad.history}
                  dispatchHistory={(action) => dispatch({ type: "history", questionId, action })}
                  settings={scratchpad.settings}
                  onSettingsChange={(settings) => dispatch({ type: "settings", questionId, settings })}
                />
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
