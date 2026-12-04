"use client";

import { Menu, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

const iconButton =
  "grid size-11 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-surface hover:text-foreground";

export function AppChrome({ brand, navigation, controls, settings, footer, children }: {
  brand: ReactNode;
  navigation: ReactNode;
  controls: ReactNode;
  settings: ReactNode;
  footer: ReactNode;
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
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-20 focus:rounded-md focus:bg-background focus:p-3 focus:text-foreground"
      >
        Pular para o conteúdo
      </a>
      <header ref={header} className="sticky top-0 z-10 border-b bg-background">
        {/* Marca e configurações junto às bordas reais da janela, como no rodapé. */}
        <div className="px-5 sm:px-8">
          <div className="flex min-h-16 items-center gap-2">
            {brand}
            <div className="ms-6 hidden md:block lg:ms-10">{navigation}</div>
            <div className="-me-3 ms-auto flex items-center gap-0.5">
              {controls}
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
              {settings}
            </div>
          </div>
        </div>
      </header>
      {children}
      {footer}
      <dialog
        id="mobile-navigation"
        ref={drawer}
        aria-label="Menu de navegação"
        className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-[min(19rem,calc(100%-2rem))] max-w-none overflow-y-auto border-l bg-background p-0 text-foreground backdrop:bg-overlay"
        onClick={(event) => {
          if (
            event.target === event.currentTarget ||
            (event.target instanceof Element && event.target.closest("a"))
          ) {
            drawer.current?.close();
          }
        }}
      >
        <div className="flex min-h-full flex-col">
          <div className="flex h-16 shrink-0 items-center justify-between border-b pr-2 pl-5">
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
