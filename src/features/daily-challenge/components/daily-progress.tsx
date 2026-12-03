"use client";

import { accountStorageKey } from "@/features/account/account-progress";
import { answerKey, timerKey } from "../student-progress";
import { useQuestionSelection } from "./question-selection-provider";
import { QuestionTimer } from "./question-timer";
import { useStudentProgress } from "./use-student-progress";

export function DailyProgress() {
  const { challenge, responses, ready } = useQuestionSelection();
  const { writeFailed, account } = useStudentProgress();
  const total = challenge.items.length;
  const count = challenge.items.filter(({ itemId }) => responses.get(itemId)?.status === "graded").length;
  return (
    <div className="mt-2 text-sm">
      <p aria-live="polite" aria-atomic="true" className={count === total ? "font-semibold text-success" : "font-medium text-foreground"}>
        {ready ? (count === total ? `Desafio concluído · ${count} de ${total} questões` : `${count} de ${total} questões concluídas`) : "Carregando progresso…"}
      </p>
      {writeFailed && <p className="mt-1">O navegador não conseguiu salvar uma resposta. Ela fica disponível nesta aba enquanto a página estiver aberta.</p>}
      {(account.status === "pending" || account.status === "unavailable") && (
        <p className="mt-1 text-muted-foreground" role="status">{account.status === "pending"
          ? "Sincronizando respostas…" : "Sincronização indisponível. Você pode continuar estudando."}</p>
      )}
    </div>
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

