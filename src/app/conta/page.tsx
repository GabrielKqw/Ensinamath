import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { AccountPage } from "@/features/account/account-page";
import { accountConfig } from "@/features/account/auth-server";

export const metadata = {
  title: "Conta",
  robots: { index: false, follow: false },
};

export default async function Page({ searchParams }: { searchParams: Promise<{ estado?: string }> }) {
  const { estado } = await searchParams;
  if (!accountConfig()) {
    return (
      <div data-study-page="">
        <h1 className="text-[2rem] leading-tight font-semibold tracking-tight sm:text-[2.75rem]">Conta</h1>
        <div className="mt-6 grid gap-8 border-t pt-6 sm:mt-8 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-12 lg:pt-8">
          <section aria-labelledby="guest-study-title">
            <h2 id="guest-study-title" className="text-2xl font-semibold tracking-tight">Estude sem cadastro</h2>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              Contas indisponíveis neste ambiente.
            </p>
            <p className="mt-1 max-w-prose leading-7">
              Você pode resolver o desafio diário, consultar as resoluções e acompanhar seu desempenho neste navegador.
            </p>
            <Link href="/" prefetch={false}
              className="mt-5 inline-flex min-h-11 items-center gap-3 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover motion-safe:transition-colors">
              Voltar ao desafio <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </section>
          <section aria-labelledby="local-progress-title" className="border-t pt-5 lg:border-t-0 lg:border-s lg:ps-6 lg:pt-0">
            <h2 id="local-progress-title" className="text-base font-semibold">Progresso neste navegador</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Seu histórico fica no navegador em que você estudou. A sincronização entre dispositivos está desabilitada.
            </p>
            <Link href="/estatisticas" prefetch={false}
              className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4 hover:text-primary-hover">
              Ver estatísticas
            </Link>
          </section>
        </div>
      </div>
    );
  }

  return <AccountPage notice={estado} />;
}
