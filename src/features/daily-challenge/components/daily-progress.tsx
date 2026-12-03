"use client";

import { answerKey, timerKey } from "../student-progress";
import { useQuestionSelection } from "./question-selection-provider";
import { QuestionTimer } from "./question-timer";
import { useStudentProgress } from "./use-student-progress";

export function DailyProgress() {
  const { challenge, responses, ready } = useQuestionSelection();
  const { writeFailed } = useStudentProgress();
  const total = challenge.items.length;
  const count = challenge.items.filter(({ itemId }) => responses.get(itemId)?.status === "graded").length;
  return (
    <div className="mt-2 text-sm">
      <p aria-live="polite" aria-atomic="true" className={count === total ? "font-semibold text-success" : "font-medium text-foreground"}>
        {ready ? (count === total ? `Desafio concluído · ${count} de ${total} questões` : `${count} de ${total} questões concluídas`) : "Carregando progresso…"}
      </p>
      {writeFailed && <p className="mt-1">O navegador não conseguiu salvar uma resposta. Ela fica disponível nesta aba enquanto a página estiver aberta.</p>}
    </div>
  );
}

export function CurrentQuestionTimer({ questionId }: { questionId: string }) {
  const { challenge, responses, ready } = useQuestionSelection();
  const { answers } = useStudentProgress();
  if (!ready) return null;
  const identity = { ...challenge, itemId: questionId };
  const status = responses.get(questionId)?.status;
  return <QuestionTimer storageKey={timerKey(identity)} date={challenge.date} graded={status === "graded"} submitting={status === "submitting"}
    finalMs={answers.get(answerKey(identity))?.elapsedMs ?? null} />;
}

