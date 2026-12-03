"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartNoAxesColumn, CalendarDays, CircleHelp, Pi, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { AppChrome } from "./app-chrome";
import { AppearanceSettings } from "./appearance-settings";

const destinations = [
  { href: "/", label: "Desafio diário", Icon: CalendarDays },
  { href: "/estatisticas", label: "Estatísticas", Icon: ChartNoAxesColumn },
  { href: "/conta", label: "Conta", Icon: UserRound },
];

const rowClass =
  "flex min-h-11 w-full items-center gap-2.5 rounded-md px-3 text-left text-sm group-data-[collapsed=true]/sidebar:justify-center group-data-[collapsed=true]/sidebar:px-0";

function Brand() {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground">
        <Pi size={19} aria-hidden="true" />
      </span>
      <span className="font-semibold tracking-tight group-data-[collapsed=true]/sidebar:sr-only">
        EnsinaMath
      </span>
    </div>
  );
}

function Navigation() {
  const pathname = usePathname();
  return (
    <>
      <nav aria-label="Navegação principal" className="px-3 pt-5">
        <ul className="space-y-1">
          {destinations.map(({ href, label, Icon }) => (
            <li key={href}>
              <Link
                href={href}
                prefetch={false}
                aria-current={pathname === href ? "page" : undefined}
                title={label}
                className={rowClass + " text-muted-foreground hover:bg-accent/80 aria-[current=page]:bg-accent aria-[current=page]:font-medium aria-[current=page]:text-accent-foreground"}
              >
                <Icon size={18} className="shrink-0" aria-hidden="true" />
                <span className="group-data-[collapsed=true]/sidebar:sr-only">{label}</span>
              </Link>
            </li>
          ))}
          <li>
            <span role="link" aria-disabled="true" title="Como jogar · Em breve" className={rowClass + " text-muted-foreground"}>
              <CircleHelp size={18} className="shrink-0" aria-hidden="true" />
              <span className="group-data-[collapsed=true]/sidebar:sr-only">Como jogar</span>
              <span className="ml-auto text-xs group-data-[collapsed=true]/sidebar:sr-only">Em breve</span>
            </span>
          </li>
        </ul>
      </nav>
      <div className="mt-auto border-t p-3">
        <AppearanceSettings triggerClassName={rowClass} />
      </div>
    </>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <AppChrome brand={<Brand />} navigation={<Navigation />}>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-3xl px-5 pt-16 pb-16 sm:px-8 md:pt-24 lg:pt-28 has-[[data-daily-workspace]]:max-w-none"
      >
        {children}
      </main>
    </AppChrome>
  );
}
