import type { ReactNode } from "react";

// Cabeçalho de seção de largura total, alinhado à coluna do conteúdo.
export function SectionBand({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header data-section-band="" className="-mx-5 border-b px-5 sm:-mx-8 sm:px-8">
      <div className="mx-auto flex max-w-[var(--band-max,44rem)] flex-col gap-2 py-6 sm:py-8">
        <h1 className="font-display text-[1.875rem] leading-tight font-bold tracking-[-0.02em] sm:text-[2.25rem]">{title}</h1>
        {children && <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm text-muted-foreground">{children}</div>}
      </div>
    </header>
  );
}
