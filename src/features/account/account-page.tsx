"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import { useAnonymousProgress } from "@/features/daily-challenge/components/use-student-progress";
import { accountRequest, announceAccountChange, getAccountProgress, leaveAccount, refreshAccountProgress, useAccountProgress } from "./account-progress";
import { importLimit, parseElapsed } from "./progress-input";

const messages: Record<string, string> = {
  unavailable: "O serviço está indisponível. Tente novamente em instantes.",
  invalid: "Confira os dados informados e tente novamente.",
  session: "Sua sessão mudou ou expirou. Entre novamente para continuar.",
  deleted: "Sua conta e o histórico sincronizado foram excluídos.",
  signed_out: "Você saiu da conta.",
  verify_delete: "A confirmação expirou. Confirme sua identidade com Google novamente.",
  "oauth-outra-conta": "Escolha a mesma conta do Google ou saia antes de trocar de conta.",
  "oauth-cancelado": "A autorização no Google foi cancelada. Você pode tentar novamente.",
  "oauth-invalido": "A autorização expirou ou já foi usada. Inicie o acesso de novo nesta página.",
  "oauth-indisponivel": "Não foi possível concluir a autorização com Google. Tente novamente.",
  "exclusao-verificada": "Identidade confirmada. Você pode excluir sua conta agora.",
  imported: "Histórico do navegador importado.",
  references: "O histórico contém respostas que não correspondem a desafios publicados. As respostas já importadas foram preservadas.",
};

const primary = "min-h-11 w-fit rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground enabled:hover:bg-primary-hover disabled:cursor-default disabled:opacity-50 motion-safe:transition-colors";
const linkButton = "inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4 hover:text-primary-hover";

export function AccountPage({ notice }: { notice?: string }) {
  const account = useAccountProgress();
  const anonymous = useAnonymousProgress();
  const [message, setMessage] = useState(notice && Object.hasOwn(messages, notice) ? messages[notice] : "");
  const [busy, setBusy] = useState(false);
  const [confirmExit, setConfirmExit] = useState<string | null>(null);
  const [importGeneration, setImportGeneration] = useState<number | null>(null);
  const importConfirmed = importGeneration === account.generation;
  const profile = account.profile;
  const departingOwner = profile?.id ?? account.expiredOwner;

  useEffect(() => {
    if (notice) {
      if (notice === "conectado" || notice === "exclusao-verificada") announceAccountChange();
      window.history.replaceState(null, "", "/conta");
    }
  }, [notice]);

  async function exit(discard: boolean) {
    if (!departingOwner || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const status = await leaveAccount(departingOwner, discard);
      setConfirmExit(status === "pending" ? departingOwner : null);
      setMessage(messages[status] ?? "");
      if (status === "session") void refreshAccountProgress();
    } catch {
      setMessage(messages.unavailable);
    } finally {
      setBusy(false);
    }
  }

  async function submit(action: "google" | "verify_delete" | "delete", confirmed = false) {
    if (busy) return;
    const generation = account.generation;
    setBusy(true);
    setMessage("");
    try {
      const response = await accountRequest("/api/account", {
        action, expected: departingOwner, confirmed,
      });
      const { status, url } = await response.json();
      if (getAccountProgress().generation !== generation) return;
      if (response.ok && status === "redirect" && typeof url === "string") {
        window.location.assign(url);
        return;
      }
      setMessage(messages[status] ?? "");
      if (status === "deleted") announceAccountChange(profile?.id);
      else if (status === "session" || status === "verify_delete") void refreshAccountProgress();
    } catch {
      if (getAccountProgress().generation === generation) setMessage(messages.unavailable);
    } finally {
      setBusy(false);
    }
  }

  async function importHistory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile || busy || !importConfirmed) return;
    const generation = account.generation;
    setBusy(true);
    setMessage("");
    try {
      const answers = [...anonymous.answers.values()].map(({ itemId, challengeId, date, alternativeId, elapsedMs, result }) => ({
        itemId, challengeId, date, alternativeId, elapsedMs: parseElapsed(elapsedMs), correct: result.correct,
      }));
      for (let index = 0; index < answers.length; index += importLimit) {
        if (getAccountProgress().generation !== generation) return;
        const response = await accountRequest("/api/study-progress", { action: "import", confirmed: true,
          expected: profile.id, answers: answers.slice(index, index + importLimit) });
        if (getAccountProgress().generation !== generation) return;
        if (!response.ok) {
          const { status } = await response.json();
          setMessage(messages[status] ?? messages.unavailable);
          return;
        }
      }
      setImportGeneration(null);
      setMessage(messages.imported);
    } catch {
      if (getAccountProgress().generation === generation) setMessage(messages.unavailable);
    } finally {
      setBusy(false);
      void refreshAccountProgress();
    }
  }

  const exitControls = departingOwner && (
    <section className="mt-7 border-t border-border pt-3" aria-label="Saída da conta">
      {confirmExit === departingOwner ? (
        <>
          <p role="alert" className="text-sm">As respostas pendentes serão perdidas se você sair agora.</p>
          <div className="mt-2 flex flex-wrap gap-x-5">
            <button type="button" className={linkButton} disabled={busy} onClick={() => setConfirmExit(null)}>Cancelar saída</button>
            <button type="button" className={linkButton} disabled={busy} onClick={() => void exit(true)}>Descartar e sair</button>
          </div>
        </>
      ) : (
        <button type="button" className={linkButton} disabled={busy} onClick={() => void exit(false)}>
          {profile ? "Sair da conta" : "Trocar de conta"}
        </button>
      )}
    </section>
  );

  return (
    <div data-study-page="">
      <h1 className="text-[2rem] leading-tight font-semibold tracking-tight sm:text-[2.75rem]">
        {profile ? "Sua conta" : account.status === "disabled" || account.status === "checking" ? "Conta" : "Entrar"}
      </h1>
      <p className="mt-3 leading-7 text-muted-foreground [overflow-wrap:anywhere]">
        {profile ? profile.email : account.status === "disabled" || account.status === "checking" ? null
            : "Sincronize seu progresso entre dispositivos. Você também pode estudar sem conta."}
      </p>
      <div className="mt-6 max-w-lg border-t">
        {message && !account.profile && <p className="mt-5 text-sm" role="status">{message}</p>}
        {!message && !profile && account.status === "unavailable" && <p className="mt-5 text-sm" role="status">{messages.unavailable}</p>}
        {account.status === "expired" && <p className="mt-5 text-sm" role="status">
          Sua sessão expirou. Entre na mesma conta para retomar a sincronização.
        </p>}
        {account.status === "checking" ? <p className="mt-5 text-sm" role="status">Verificando sessão…</p>
          : account.status === "disabled" ? <p className="mt-5 text-sm">Contas indisponíveis neste ambiente.</p>
          : profile ? (
            <>
              <p className="mt-5 text-sm text-muted-foreground" role="status">
                {account.status === "synced" ? "Progresso sincronizado." : account.status === "pending"
                  ? "Sincronizando respostas…" : "Sincronização indisponível. Você pode continuar estudando."}
              </p>
              {account.rejected && <p className="mt-2 text-sm">Uma resposta salva neste navegador não pôde ser sincronizada.</p>}
              {account.status === "unavailable" && <button type="button" className={linkButton}
                onClick={() => void refreshAccountProgress()}>Tentar sincronizar novamente</button>}
              {anonymous.answers.size > 0 && (
                <section className="mt-7 border-t border-border pt-5" aria-labelledby="import-title">
                  <h2 id="import-title" className="text-lg font-semibold">Importar histórico deste navegador</h2>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    Você tem {anonymous.answers.size} {anonymous.answers.size === 1 ? "resposta" : "respostas"} de estudos sem conta.
                    Respostas importadas aparecem no histórico. Os indicadores da conta usam correções sincronizadas pelo servidor.
                  </p>
                  <form className="mt-4 grid gap-3" onSubmit={(event) => void importHistory(event)}>
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <input type="checkbox" required checked={importConfirmed}
                        onChange={(event) => setImportGeneration(event.target.checked ? account.generation : null)} />
                      Quero associar esse histórico à minha conta.
                    </label>
                    <button className={primary} disabled={busy || !importConfirmed}>Importar histórico</button>
                  </form>
                </section>
              )}
              {exitControls}
              <details className="mt-5 border-t border-border pt-3" open={profile.deletionVerified || undefined}>
                <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">Excluir conta</summary>
                <p className="mb-4 text-sm leading-6 text-muted-foreground">A exclusão é permanente e remove o histórico sincronizado e as respostas pendentes desta conta.</p>
                {profile.deletionVerified ? (
                  <form className="grid gap-4" onSubmit={(event) => {
                    event.preventDefault();
                    void submit("delete", new FormData(event.currentTarget).get("confirm") === "on");
                  }}>
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <input name="confirm" type="checkbox" required />
                      Confirmo a exclusão da minha conta.
                    </label>
                    <button className="min-h-11 w-fit rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-accent disabled:opacity-50"
                      disabled={busy}>Excluir minha conta</button>
                  </form>
                ) : (
                  <button type="button" className={linkButton} disabled={busy} onClick={() => void submit("verify_delete")}>
                    Confirmar identidade com Google
                  </button>
                )}
              </details>
            </>
          ) : (
            <>
              <button type="button" disabled={busy} onClick={() => void submit("google")}
                className="mt-6 inline-flex min-h-11 items-center justify-center gap-[10px] rounded-md border border-[#747775] bg-white px-3 text-sm font-medium text-[#1f1f1f] [font-family:Roboto,Arial,sans-serif] enabled:hover:bg-[#f2f2f2] disabled:opacity-60 dark:border-[#8e918f] dark:bg-[#131314] dark:text-[#e3e3e3] dark:enabled:hover:bg-[#252526]">
                <Image src="/google-g.png" width={18} height={18} alt="" unoptimized />
                Continuar com Google
              </button>
              {exitControls}
            </>
          )}
        {message && account.profile && <p className="mt-5 text-sm" role="status">{message}</p>}
        <Link href="/" prefetch={false} className={linkButton + " mt-5"}>Voltar ao desafio</Link>
      </div>
    </div>
  );
}
