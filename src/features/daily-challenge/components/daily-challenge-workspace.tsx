"use client";

import { NotebookPen, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useId, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { getScratchpadPresentation } from "../daily-scratchpad";
import { useDailyScratchpad } from "./daily-scratchpad-provider";
import { ScratchpadDialog } from "./scratchpad-dialog";

const WhiteboardCanvas = dynamic(
  () => import("@/features/whiteboard/whiteboard-canvas").then((module) => module.WhiteboardCanvas),
  { loading: () => <p role="status" className="py-4 text-sm text-muted-foreground">Carregando rascunho…</p> },
);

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
  const openButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const lastFocusInPanel = useRef(false);
  const restoreFocus = useRef<boolean | null>(null);
  const panelId = useId();
  const [presentation, setPresentation] = useState<ReturnType<typeof getScratchpadPresentation>>("modal");
  const { state, dispatch } = useDailyScratchpad();
  const opening = state.opening?.questionId === questionId ? state.opening : null;
  const scratchpad = opening && state.drafts.get(questionId);
  const open = Boolean(scratchpad);
  const desktopOpen = open && presentation === "desktop";

  useLayoutEffect(() => {
    const workspace = workspaceRef.current;
    if (!workspace) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width } = entry.contentRect;
      setPresentation((previous) => getScratchpadPresentation(width, previous, open));
    });
    observer.observe(workspace);
    return () => observer.disconnect();
  }, [open]);

  useLayoutEffect(() => {
    if (desktopOpen) closeButtonRef.current?.focus();
    if (!open && restoreFocus.current !== null) {
      openButtonRef.current?.focus({ preventScroll: restoreFocus.current });
      restoreFocus.current = null;
    }
  }, [desktopOpen, open]);

  useLayoutEffect(() => {
    if (!opening) {
      if (state.opening) dispatch({ type: "close", opening: state.opening });
      return;
    }
    const closeOnNavigation = () => {
      restoreFocus.current = true;
      dispatch({ type: "close", opening });
    };
    window.addEventListener("popstate", closeOnNavigation);
    // Refreshing the same question can hide the workspace briefly while retaining its draft.
    return () => window.removeEventListener("popstate", closeOnNavigation);
  }, [dispatch, opening, state.opening]);

  useLayoutEffect(() => {
    if (lastFocusInPanel.current && document.activeElement === document.body) {
      focusCurrentDifficulty(workspaceRef.current);
    }
    lastFocusInPanel.current = false;
  }, [questionId]);

  function dismissScratchpad() {
    if (!opening) return;
    restoreFocus.current = !desktopOpen;
    dispatch({ type: "close", opening });
  }

  function toggleScratchpad() {
    if (open) {
      dismissScratchpad();
      return;
    }
    const width = workspaceRef.current?.getBoundingClientRect().width ?? 0;
    setPresentation(getScratchpadPresentation(width, presentation, false));
    dispatch({ type: "open", opening: { questionId } });
  }

  const whiteboard = opening && scratchpad && (
    <WhiteboardCanvas
      draft={scratchpad}
      history={scratchpad.history}
      dispatchHistory={(action) => dispatch({ type: "history", opening, action })}
      settings={scratchpad.settings}
      onSettingsChange={(settings) => dispatch({ type: "settings", opening, settings })}
      fillAvailableSpace={!desktopOpen}
    />
  );

  return (
    <div
      ref={workspaceRef}
      data-daily-workspace=""
      onFocusCapture={(event) => { lastFocusInPanel.current = !!event.target.closest("[data-scratchpad-view]"); }}
    >
      <div className={desktopOpen ? "mx-auto max-w-7xl" : "mx-auto max-w-176"}>
        {intro}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-x-1 border-b border-border sm:gap-x-3">
          {navigation}
          <button
            ref={openButtonRef}
            type="button"
            aria-label={open ? "Ocultar rascunho" : "Abrir rascunho"}
            aria-haspopup={presentation === "modal" ? "dialog" : undefined}
            aria-expanded={open}
            aria-controls={panelId}
            className="ml-auto inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1 rounded-md px-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px] sm:gap-2 sm:px-3"
            onClick={toggleScratchpad}
          >
            <NotebookPen className="size-4 shrink-0" aria-hidden="true" />
            <span className="hidden min-[360px]:inline">Rascunho</span>
          </button>
        </div>
        <div className={desktopOpen ? "grid grid-cols-[minmax(448px,1fr)_minmax(432px,1fr)] gap-[32px]" : undefined}>
          <div className="min-w-0">{children}</div>
          {desktopOpen ? (
            <section
              id={panelId}
              data-scratchpad-view=""
              aria-label="Rascunho"
              className="mt-6 min-w-0 self-start space-y-2 [--whiteboard-height:clamp(16rem,52dvh,28rem)] [@media(min-height:760px)]:sticky [@media(min-height:760px)]:top-18"
            >
              <header className="flex items-center justify-between">
                <h2 className="text-lg font-semibold tracking-tight">Rascunho</h2>
                <button
                  ref={closeButtonRef}
                  type="button"
                  aria-label="Fechar rascunho"
                  title="Fechar rascunho"
                  className="grid size-11 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
                  onClick={dismissScratchpad}
                >
                  <X className="size-5" aria-hidden="true" />
                </button>
              </header>
              {whiteboard}
            </section>
          ) : open ? (
            <ScratchpadDialog id={panelId} onDismiss={dismissScratchpad}>{whiteboard}</ScratchpadDialog>
          ) : <div id={panelId} hidden />}
        </div>
      </div>
    </div>
  );
}
