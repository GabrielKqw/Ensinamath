"use client";

import { Menu, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

const iconButton =
  "grid size-11 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground";

export function AppChrome({ brand, navigation, controls, children }: {
  brand: ReactNode;
  navigation: ReactNode;
  controls: ReactNode;
  children: ReactNode;
}) {
  const header = useRef<HTMLElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const menuToggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 48rem)");
    const closeHiddenNavigation = () => {
      header.current?.querySelector<HTMLDialogElement>("dialog[open]")?.close();
      if (desktop.matches && drawer.current?.open) {
        drawer.current.close();
        header.current?.querySelector<HTMLAnchorElement>('nav a[aria-current="page"]')?.focus();
      }
    };
    desktop.addEventListener("change", closeHiddenNavigation);
    return () => desktop.removeEventListener("change", closeHiddenNavigation);
  }, []);

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-20 focus:rounded-md focus:bg-background focus:p-3"
      >
        Pular para o conteúdo
      </a>
      <header ref={header} className="sticky top-0 z-10 border-b bg-background">
        <div className="mx-auto flex min-h-14 max-w-[90rem] items-center gap-2 px-2 sm:px-5 md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:gap-4 lg:px-8">
          <button
            type="button"
            ref={menuToggle}
            aria-label="Abrir menu"
            aria-haspopup="dialog"
            aria-controls="mobile-navigation"
            className={iconButton + " md:hidden"}
            onClick={() => drawer.current?.showModal()}
          >
            <Menu size={20} aria-hidden="true" />
          </button>
          {brand}
          <div className="hidden md:block">{navigation}</div>
          <div className="ml-auto flex items-center gap-1">{controls}</div>
        </div>
      </header>
      {children}
      <dialog
        id="mobile-navigation"
        ref={drawer}
        aria-label="Menu de navegação"
        className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-[min(19rem,calc(100%-2rem))] max-w-none overflow-y-auto border-r bg-surface p-0 text-foreground backdrop:bg-overlay"
        onClick={(event) => {
          if (
            event.target === event.currentTarget ||
            (event.target instanceof Element && event.target.closest("nav a"))
          ) {
            drawer.current?.close();
          }
        }}
      >
        <div className="flex min-h-full flex-col">
          <div className="flex h-14 shrink-0 items-center justify-between border-b pr-2 pl-4">
            {brand}
            <button type="button" aria-label="Fechar menu" className={iconButton} onClick={() => drawer.current?.close()}>
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <div className="p-3">{navigation}</div>
        </div>
      </dialog>
    </div>
  );
}
