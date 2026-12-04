"use client";

import { ArrowRight, Check, ChevronDown, X } from "lucide-react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { confirmAnswer } from "../confirm-answer";
import { getAlternativeLabel } from "../question-selection";
import type { SavedGrade } from "../student-progress";
import { useQuestionSelection } from "./question-selection-provider";
import { getResolutionBlocks } from "./resolution-presentation";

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
  const correctLabel = graded ? getAlternativeLabel(alternativeIds.indexOf(response.result.correctAlternativeId)) : "";
  const unavailable = response?.status === "failed" && response.reason === "unavailable";
  const ready = restored && response !== undefined &&
    !submitting && !graded && !unavailable && alternativeIds.includes(response.alternativeId);
  const [updated, setUpdated] = useState<{ saved: SavedGrade; presentation: SavedGrade } | null>(null);
  const pending = useRef<SavedGrade | null>(null);
  const saved = graded ? response.result : null;
  const presentation = updated && updated.saved === saved ? updated.presentation : saved;

  async function refreshPresentation() {
    if (response?.status !== "graded" || updated?.saved === response.result || pending.current === response.result) return;
    const { alternativeId, result: saved } = response;
    pending.current = saved;
    try {
      // Reuse the confirmation boundary without sending progress or rewriting the attempt.
      const result = await confirmAnswer(questionId, alternativeId);
      if (pending.current === saved && result.ok && result.itemId === questionId &&
          result.alternativeId === alternativeId && result.correctAlternativeId === saved.correctAlternativeId &&
          result.correct === saved.correct) {
        setUpdated({ saved, presentation: result });
      }
    } catch {
      // The authorized local snapshot remains usable offline.
    } finally {
      if (pending.current === saved) pending.current = null;
    }
  }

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
    <footer className="mt-5 space-y-3 sm:mt-6">
      <button
        type="button"
        disabled={!ready && !unavailable}
        onClick={() => unavailable ? router.refresh() : void confirm(questionId)}
        className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-3 rounded-md border border-transparent bg-primary px-4 text-sm font-semibold text-primary-foreground enabled:hover:bg-primary-hover disabled:cursor-default disabled:border-border disabled:bg-surface disabled:text-muted-foreground motion-safe:transition-colors"
      >
        {submitting ? "Enviando…" : graded ? "Resposta confirmada" : unavailable ? "Atualizar desafio" : "Confirmar resposta"}
        {ready && <ArrowRight className="size-4" aria-hidden="true" />}
      </button>
      <p role="status" className={"flex items-center gap-2 text-sm font-semibold " + messageColor}>
        {graded && (response.result.correct ? <Check className="size-4" aria-hidden="true" /> : <X className="size-4" aria-hidden="true" />)}
        {message}
      </p>
      {presentation && (
        <details key={questionId} className="group rounded-md border bg-surface px-4" onToggle={(event) => {
          if (event.currentTarget.open) void refreshPresentation();
        }}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-semibold text-primary [&::-webkit-details-marker]:hidden">
            Ver resolução comentada
            <ChevronDown className="size-4 shrink-0 group-open:rotate-180 motion-safe:transition-transform" aria-hidden="true" />
          </summary>
          <div className="space-y-4 border-t border-border py-4">
            <h3 className="sr-only">Resolução comentada</h3>
            <Resolution blocks={getResolutionBlocks(presentation.solution, correctLabel)} images={presentation.images} />
            <p className="text-sm font-semibold">
              Alternativa correta: {correctLabel}.
            </p>
          </div>
        </details>
      )}
    </footer>
  );
}
