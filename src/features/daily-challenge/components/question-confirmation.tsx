"use client";

import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { getAlternativeLabel } from "../question-selection";
import { useQuestionSelection } from "./question-selection-provider";

const Resolution = dynamic(() => import("@/components/content/content-blocks").then(({ ContentBlocks }) => ContentBlocks));

const failureMessages = {
  validation: "Não foi possível validar a resposta. Confira a alternativa e tente novamente.",
  unavailable: "Esta questão ou alternativa não está mais disponível. Atualize o desafio.",
  connection: "A correção está temporariamente indisponível. Tente novamente.",
};

export function QuestionConfirmation({
  questionId,
  alternativeIds,
}: {
  questionId: string;
  alternativeIds: readonly string[];
}) {
  const { responses, confirm, ready: restored } = useQuestionSelection();
  const router = useRouter();
  const response = responses.get(questionId);
  const submitting = response?.status === "submitting";
  const graded = response?.status === "graded";
  const unavailable = response?.status === "failed" && response.reason === "unavailable";
  const ready = restored && response !== undefined &&
    !submitting && !graded && !unavailable && alternativeIds.includes(response.alternativeId);

  let message = "";
  let messageColor = "text-muted-foreground";
  if (submitting) {
    message = "Corrigindo resposta…";
  } else if (response?.status === "failed") {
    message = failureMessages[response.reason];
    messageColor = "text-destructive";
  } else if (graded) {
    message = response.result.correct ? "Você acertou!" : "Você errou.";
    messageColor = response.result.correct ? "text-success" : "text-destructive";
  }

  return (
    <footer className="mt-6">
      <button
        type="button"
        disabled={!ready && !unavailable}
        onClick={() => unavailable ? router.refresh() : void confirm(questionId)}
        className="min-h-11 min-w-44 cursor-pointer rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground enabled:hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
      >
        {submitting ? "Enviando…" : graded ? "Resposta confirmada" : unavailable ? "Atualizar desafio" : "Confirmar resposta"}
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
            <Resolution blocks={response.result.solution} images={response.result.images} />
            <p className="text-sm font-semibold">
              Alternativa correta: {getAlternativeLabel(alternativeIds.indexOf(response.result.correctAlternativeId))}.
            </p>
          </div>
        </details>
      )}
    </footer>
  );
}
