"use client";

import { getAlternativeLabel } from "../question-selection";
import { useQuestionSelection } from "./question-selection-provider";

export function QuestionConfirmation({
  questionId,
  alternativeIds,
}: {
  questionId: string;
  alternativeIds: readonly string[];
}) {
  const { responses, confirm } = useQuestionSelection();
  const response = responses.get(questionId);
  const submitting = response?.status === "submitting";
  const graded = response?.status === "graded";
  const ready = response !== undefined &&
    !submitting && !graded && alternativeIds.includes(response.alternativeId);

  let message = "";
  let messageColor = "text-muted-foreground";
  if (submitting) {
    message = "Corrigindo resposta…";
  } else if (response?.status === "failed") {
    message = response.reason === "validation"
      ? "Não foi possível validar a resposta. Tente novamente."
      : "Não foi possível enviar a resposta. Tente novamente.";
    messageColor = "text-destructive";
  } else if (graded) {
    message = response.result.correct ? "Você acertou!" : "Você errou.";
    messageColor = response.result.correct ? "text-success" : "text-destructive";
  }

  return (
    <footer className="mt-6">
      <button
        type="button"
        disabled={!ready}
        onClick={() => void confirm(questionId, alternativeIds)}
        className="min-h-11 min-w-44 cursor-pointer rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground enabled:hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
      >
        {submitting ? "Enviando…" : graded ? "Resposta confirmada" : "Confirmar resposta"}
      </button>
      <p role="status" className={"mt-2 min-h-10 text-sm font-medium " + messageColor}>
        {message}
      </p>
      {graded && (
        <details key={questionId} className="border-t border-border pt-2">
          <summary className="w-fit cursor-pointer py-3 text-sm font-semibold text-primary focus-visible:outline-2 focus-visible:outline-offset-2">
            Ver resolução comentada
          </summary>
          <div className="mt-2 space-y-4">
            <h3 className="sr-only">Resolução comentada</h3>
            {response.result.resolution}
            <p className="text-sm font-semibold">
              Alternativa correta: {getAlternativeLabel(alternativeIds.indexOf(response.result.correctAlternativeId))}.
            </p>
          </div>
        </details>
      )}
    </footer>
  );
}
