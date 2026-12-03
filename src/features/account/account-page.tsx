"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useAnonymousProgress } from "@/features/daily-challenge/components/use-student-progress";
import { accountRequest, announceAccountChange, getAccountProgress, leaveAccount, refreshAccountProgress, useAccountProgress } from "./account-progress";
import { importLimit, parseElapsed } from "./progress-input";

type Mode = "login" | "register" | "recover";

const views = {
  login: { title: "Entrar", button: "Entrar" },
  register: { title: "Criar conta", button: "Criar conta" },
  recover: { title: "Recuperar senha", button: "Enviar link de recuperação" },
};
const messages: Record<string, string> = {
  email_requested: "Se o endereço puder receber essa solicitação, enviaremos um link por e-mail.",
  credentials: "Não foi possível entrar com essas credenciais. Confira os dados e a confirmação do e-mail.",
  unavailable: "O serviço está indisponível. Tente novamente em instantes.",
  invalid: "Confira os dados informados e tente novamente.",
  session: "Sua sessão mudou ou expirou. Entre novamente para continuar.",
  password: "Escolha uma senha diferente com pelo menos 8 caracteres.",
  password_changed: "Senha atualizada.",
  deleted: "Sua conta e o histórico sincronizado foram excluídos.",
  signed_out: "Você saiu da conta.",
  leave_first: "Encerre a sessão anterior nesta página antes de entrar em outra conta.",
  "link-outra-conta": "Encerre a sessão anterior nesta página e solicite um novo link.",
  confirmado: "E-mail confirmado.",
  "link-invalido": "O link expirou ou já foi utilizado. Solicite um novo acesso.",
  "link-indisponivel": "Não foi possível abrir o link agora. Tente novamente.",
  imported: "Histórico do navegador importado.",
  references: "O histórico contém respostas que não correspondem a desafios publicados. As respostas já importadas foram preservadas.",
};

const fieldClass = "mt-1 min-h-11 w-full rounded-md border border-input bg-background px-3 text-base focus-visible:outline-2 focus-visible:outline-primary";
const primary = "min-h-11 w-fit rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground enabled:hover:bg-primary-hover disabled:cursor-default disabled:opacity-50 motion-safe:transition-colors";
const linkButton = "inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4 hover:text-primary-hover";

export function AccountPage({ notice }: { notice?: string }) {
  const account = useAccountProgress();
  const anonymous = useAnonymousProgress();
  const [mode, setMode] = useState<Mode>("login");
  const [message, setMessage] = useState(notice ? messages[notice] ?? "" : "");
  const [busy, setBusy] = useState(false);
  const [confirmExit, setConfirmExit] = useState<string | null>(null);
  const [importGeneration, setImportGeneration] = useState<number | null>(null);
  const importConfirmed = importGeneration === account.generation;
  const profile = account.profile;
  const departingOwner = profile?.id ?? account.expiredOwner;
  const current = views[mode];

  useEffect(() => {
    if (notice === "confirmado" || notice === "redefinir") {
      announceAccountChange();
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
      if (status === "signed_out") setMode("login");
    } catch {
      setMessage(messages.unavailable);
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>, action: Mode | "reset" | "delete") {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const generation = account.generation;
    setBusy(true);
    setMessage("");
    try {
      const response = await accountRequest("/api/account", {
        action, email: data.get("email"), password: data.get("password"),
        expected: departingOwner, confirmed: data.get("confirm") === "on",
      });
      const { status } = await response.json();
      if (getAccountProgress().generation !== generation) return;
      setMessage(messages[status] ?? "");
      if (response.ok) form.reset();
      if (status === "signed_in" || status === "deleted") announceAccountChange(status === "deleted" ? profile?.id : undefined);
      else if (status === "password_changed" || status === "session") void refreshAccountProgress();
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
        {profile?.recovery ? "Redefinir senha" : profile ? "Sua conta" : account.status === "disabled" || account.status === "checking" ? "Conta" : current.title}
      </h1>
      <p className="mt-3 leading-7 text-muted-foreground [overflow-wrap:anywhere]">
        {profile?.recovery ? "Escolha uma nova senha para voltar a acessar sua conta."
          : profile ? profile.email : account.status === "disabled" || account.status === "checking" ? null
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
          : profile?.recovery ? (
            <form className="mt-6 grid gap-4" onSubmit={(event) => void submit(event, "reset")}>
              <Password label="Nova senha" fresh />
              <button className={primary} disabled={busy}>Salvar nova senha</button>
            </form>
          ) : profile ? (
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
                    A importação preserva o histórico já salvo na conta e identifica esses resultados como importados.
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
              <details className="mt-5 border-t border-border pt-3">
                <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">Excluir conta</summary>
                <p className="mb-4 text-sm leading-6 text-muted-foreground">A exclusão é permanente e remove o histórico sincronizado e as respostas pendentes desta conta.</p>
                <form className="grid gap-4" onSubmit={(event) => void submit(event, "delete")}>
                  <Password label="Senha atual" />
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input name="confirm" type="checkbox" required />
                    Confirmo a exclusão da minha conta.
                  </label>
                  <button className="min-h-11 w-fit rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-accent disabled:opacity-50"
                    disabled={busy}>Excluir minha conta</button>
                </form>
              </details>
            </>
          ) : (
            <>
              <form key={mode} className="mt-6 grid gap-4" onSubmit={(event) => void submit(event, mode)}>
                <label className="block text-sm font-medium">
                  E-mail
                  <input className={fieldClass} type="email" name="email" autoComplete="email" required maxLength={254} />
                </label>
                {mode !== "recover" && <Password label="Senha" fresh={mode === "register"} />}
                <button className={primary} disabled={busy}>{current.button}</button>
              </form>
              <div className="mt-4 flex flex-wrap gap-x-5">
                {(["login", "register", "recover"] as const).filter((target) => target !== mode &&
                  (target !== "register" || account.status !== "expired")).map((target) => (
                  <button key={target} type="button" className={linkButton} disabled={busy}
                    onClick={() => { setMode(target); setMessage(""); }}>
                    {target === "recover" ? "Esqueci a senha" : views[target].title}
                  </button>
                ))}
              </div>
              {exitControls}
            </>
          )}
        {message && account.profile && <p className="mt-5 text-sm" role="status">{message}</p>}
        <Link href="/" prefetch={false} className={linkButton + " mt-5"}>Voltar ao desafio</Link>
      </div>
    </div>
  );
}

function Password({ label, fresh = false }: { label: string; fresh?: boolean }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <input className={fieldClass} type="password" name="password" autoComplete={fresh ? "new-password" : "current-password"}
        required minLength={fresh ? 8 : 1} maxLength={72} />
      {fresh && <span className="mt-1 block text-sm font-normal text-muted-foreground">Use pelo menos 8 caracteres.</span>}
    </label>
  );
}
