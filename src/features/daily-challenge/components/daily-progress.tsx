"use client";

import { Check, Circle, X } from "lucide-react";
import { accountStorageKey } from "@/features/account/account-progress";
import { difficultyOptions } from "../difficulty";
import { answerKey, timerKey } from "../student-progress";
import { useQuestionSelection } from "./question-selection-provider";
import { QuestionTimer } from "./question-timer";
import { useStudentProgress } from "./use-student-progress";

export function DailyProgress({ summary = false }: { summary?: boolean }) {
  const { challenge, responses, ready } = useQuestionSelection();
  const { writeFailed, account } = useStudentProgress();
  const total = challenge.items.length;
  const count = challenge.items.filter(({ itemId }) => responses.get(itemId)?.status === "graded").length;
  if (summary) {
    return (
      <p aria-live="polite" aria-atomic="true" className={count === total ? "font-semibold text-success" : "font-medium text-foreground"}>
        {ready ? (count === total ? `Desafio concluído · ${count} de ${total} questões` : `${count} de ${total} questões concluídas`) : "Carregando progresso…"}
      </p>
    );
  }

  return (
    <section aria-label="Progresso do dia" className="rounded-md border bg-surface p-4 text-sm">
      <h2 className="font-semibold">Progresso do dia</h2>
      <div className="mt-3 flex items-baseline justify-between gap-2 text-xs tabular-nums text-muted-foreground">
        <span>{ready ? `${count} de ${total} questões` : "Carregando…"}</span>
        {ready && <span className="font-semibold text-foreground">{Math.round(count / total * 100)}%</span>}
      </div>
      <progress aria-label="Questões concluídas" max={total} value={ready ? count : undefined}
        className="mt-2 block h-1.5 w-full appearance-none overflow-hidden rounded-full bg-border [&::-moz-progress-bar]:rounded-full [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-border [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-primary" />
      <ul className="mt-3 divide-y divide-border">
        {difficultyOptions.map(({ value, label }) => {
          const item = challenge.items.find(({ difficulty }) => difficulty === value);
          const response = item && responses.get(item.itemId);
          const graded = response?.status === "graded";
          const correct = graded && response.result.correct;
          const Icon = graded ? (correct ? Check : X) : Circle;
          const color = graded ? (correct ? "text-success" : "text-destructive") : "text-muted-foreground";
          return (
            <li key={value} className="flex items-center justify-between gap-2 py-2 last:pb-0">
              <span className="flex items-center gap-2"><Icon className={"size-3.5 " + color} aria-hidden="true" />{label}</span>
              <span className={"text-xs " + color}>{ready ? (graded ? (correct ? "Correta" : "Incorreta") : "Em aberto") : "—"}</span>
            </li>
          );
        })}
      </ul>
      {writeFailed && <p className="mt-2">O navegador não conseguiu salvar uma resposta. Ela fica disponível nesta aba enquanto a página estiver aberta.</p>}
      {(account.status === "pending" || account.status === "unavailable") && (
        <p className="mt-1 text-muted-foreground" role="status">{account.status === "pending"
          ? "Sincronizando respostas…" : ready
            ? "Sincronização indisponível. Você pode continuar estudando."
            : "Não foi possível verificar sua sessão. Tente novamente após reconectar."}</p>
      )}
    </section>
  );
}

export function CurrentQuestionTimer({ questionId }: { questionId: string }) {
  const { challenge, responses, ready } = useQuestionSelection();
  const { answers, account } = useStudentProgress();
  if (!ready) return null;
  const identity = { ...challenge, itemId: questionId };
  const status = responses.get(questionId)?.status;
  return <QuestionTimer storageKey={accountStorageKey(timerKey(identity), account.profile?.id ?? null)}
    generation={account.generation} date={challenge.date} graded={status === "graded"} submitting={status === "submitting"}
    finalMs={answers.get(answerKey(identity))?.elapsedMs ?? null} />;
}

