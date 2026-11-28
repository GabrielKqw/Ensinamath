"use client";

import { Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

const iconButton =
  "grid size-11 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground";

export function AppChrome({ brand, navigation, children }: {
  brand: ReactNode;
  navigation: ReactNode;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const sidebarToggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 48rem)");
    const closeDrawer = () => {
      if (desktop.matches && drawer.current?.open) {
        drawer.current.querySelector<HTMLDialogElement>("dialog[open]")?.close();
        drawer.current.close();
        sidebarToggle.current?.focus();
      }
    };
    desktop.addEventListener("change", closeDrawer);
    return () => desktop.removeEventListener("change", closeDrawer);
  }, []);

  const sidebarLabel = collapsed ? "Expandir barra lateral" : "Recolher barra lateral";
  const SidebarIcon = collapsed ? PanelLeftOpen : PanelLeftClose;

  return (
    <div className="flex min-h-dvh">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-20 focus:rounded-md focus:bg-background focus:p-3"
      >
        Pular para o conteúdo
      </a>
      <aside
        id="desktop-sidebar"
        data-collapsed={collapsed}
        className="group/sidebar sticky top-0 hidden h-dvh w-62 shrink-0 flex-col overflow-y-auto border-r bg-surface data-[collapsed=true]:w-17 md:flex"
      >
        <div className="flex h-14 shrink-0 items-center px-4 group-data-[collapsed=true]/sidebar:justify-center group-data-[collapsed=true]/sidebar:px-0">
          {brand}
        </div>
        {navigation}
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 flex h-14 items-center gap-2 border-b bg-background px-2 md:px-3">
          <button
            type="button"
            aria-label="Abrir menu"
            aria-haspopup="dialog"
            aria-controls="mobile-navigation"
            className={iconButton + " md:hidden"}
            onClick={() => drawer.current?.showModal()}
          >
            <Menu size={20} aria-hidden="true" />
          </button>
          <div className="md:hidden">{brand}</div>
          <button
            type="button"
            ref={sidebarToggle}
            aria-label={sidebarLabel}
            aria-expanded={!collapsed}
            aria-controls="desktop-sidebar"
            title={sidebarLabel}
            className={iconButton + " hidden md:grid"}
            onClick={() => setCollapsed((previous) => !previous)}
          >
            <SidebarIcon size={20} aria-hidden="true" />
          </button>
        </header>
        {children}
      </div>
      <dialog
        id="mobile-navigation"
        ref={drawer}
        aria-label="Menu de navegação"
        className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-[min(19rem,calc(100%-2rem))] max-w-none border-r bg-surface p-0 text-foreground backdrop:bg-overlay"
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
          {navigation}
        </div>
      </dialog>
    </div>
  );
}
