"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartNoAxesColumn, CalendarDays, CircleHelp, Flame, Pi, UserRound } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { useOfficialStudyDate, useStudentProgress } from "@/features/daily-challenge/components/use-student-progress";
import { summarizeProgress } from "@/features/daily-challenge/student-progress";
import { AppChrome } from "./app-chrome";
import { AppearanceSettings } from "./appearance-settings";

const destinations = [
  { href: "/", label: "Desafio diário", Icon: CalendarDays },
  { href: "/estatisticas", label: "Estatísticas", Icon: ChartNoAxesColumn },
  { href: "/conta", label: "Conta", Icon: UserRound },
];

const rowClass =
  "flex min-h-11 items-center gap-2 rounded-md px-2.5 text-sm md:whitespace-nowrap";

function Brand() {
  return (
    <div className="flex shrink-0 items-center gap-2">
      <span className="grid size-8 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground">
        <Pi size={19} aria-hidden="true" />
      </span>
      <span className="font-semibold tracking-tight">
        RoadMath
      </span>
    </div>
  );
}

function Navigation() {
  const pathname = usePathname();
  return (
    <nav aria-label="Navegação principal">
      <ul className="space-y-1 md:flex md:items-center md:gap-1 md:space-y-0">
        {destinations.map(({ href, label, Icon }) => (
          <li key={href}>
            <Link
              href={href}
              prefetch={false}
              aria-current={pathname === href ? "page" : undefined}
              title={label}
              className={rowClass + " text-muted-foreground hover:bg-accent/80 aria-[current=page]:bg-accent aria-[current=page]:font-medium aria-[current=page]:text-accent-foreground"}
            >
              <Icon size={18} className="shrink-0 md:hidden lg:block" aria-hidden="true" />
              <span>{label}</span>
            </Link>
          </li>
        ))}
        <li>
          <span className={rowClass + " text-muted-foreground"}>
            <CircleHelp size={18} className="shrink-0 md:hidden lg:block" aria-hidden="true" />
            <span>Como jogar <span className="text-xs">(em breve)</span></span>
          </span>
        </li>
      </ul>
    </nav>
  );
}

function CurrentStreak() {
  const date = useOfficialStudyDate();
  const { ready, answers } = useStudentProgress();
  const days = useMemo(() => date && ready ? summarizeProgress(answers.values(), date).streak.current : 0, [answers, date, ready]);
  if (!days) return null;
  return (
    <Link href="/estatisticas" prefetch={false} aria-label={`Sequência atual de ${days} ${days === 1 ? "dia" : "dias"}. Ver estatísticas`}
      className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-md text-sm font-medium text-primary tabular-nums hover:bg-accent">
      <Flame size={17} aria-hidden="true" />
      {days}
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <AppChrome
      brand={<Brand />}
      navigation={<Navigation />}
      controls={
        <>
          <CurrentStreak />
          <AppearanceSettings />
        </>
      }
    >
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-3xl px-5 pt-8 pb-16 sm:px-8 sm:pt-12 lg:pt-16 has-[[data-daily-workspace]]:max-w-none"
      >
        {children}
      </main>
      <footer className="mx-auto w-full max-w-3xl px-5 pb-6 sm:px-8">
        <Link href="/privacidade" prefetch={false}
          className="inline-flex min-h-11 items-center rounded-sm text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
        >
          Privacidade
        </Link>
      </footer>
    </AppChrome>
  );
}
