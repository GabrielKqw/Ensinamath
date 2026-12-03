import Link from "next/link";
import { ChartNoAxesColumn, CalendarDays, CircleHelp, Pi } from "lucide-react";
import type { ReactNode } from "react";
import { AppChrome } from "./app-chrome";
import { AppearanceSettings } from "./appearance-settings";

const upcoming = [
  { label: "Estatísticas", Icon: ChartNoAxesColumn },
  { label: "Como jogar", Icon: CircleHelp },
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
  return (
    <>
      <nav aria-label="Navegação principal" className="px-3 pt-5">
        <ul className="space-y-1">
          <li>
            <Link
              href="/"
              prefetch={false}
              aria-current="page"
              title="Desafio diário"
              className={rowClass + " bg-accent font-medium text-accent-foreground hover:bg-accent/80"}
            >
              <CalendarDays size={18} className="shrink-0" aria-hidden="true" />
              <span className="group-data-[collapsed=true]/sidebar:sr-only">Desafio diário</span>
            </Link>
          </li>
          {upcoming.map(({ label, Icon }) => (
            <li key={label}>
              <span
                role="link"
                aria-disabled="true"
                title={label + " · Em breve"}
                className={rowClass + " text-muted-foreground"}
              >
                <Icon size={18} className="shrink-0" aria-hidden="true" />
                <span className="group-data-[collapsed=true]/sidebar:sr-only">{label}</span>
                <span className="ml-auto text-xs group-data-[collapsed=true]/sidebar:sr-only">
                  Em breve
                </span>
              </span>
            </li>
          ))}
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
