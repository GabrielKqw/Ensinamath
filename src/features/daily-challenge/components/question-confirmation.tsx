"use client";

import { ArrowRight, Check, ChevronDown, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ContentBlocks } from "@/components/content/content-blocks";
import { accountStorageKey, getAccountProgress } from "@/features/account/account-progress";
import { confirmAnswer } from "../confirm-answer";
import { getAlternativeLabel } from "../question-selection";
import { cacheResolution, readResolution, resolutionKey, type SavedGrade } from "../student-progress";
import { useQuestionSelection } from "./question-selection-provider";
import { getResolutionBlocks } from "./resolution-presentation";

const presentationMaxAge = 15 * 60 * 1000;
const retryDelay = 30_000;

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
  const { responses, confirm, challenge, owner, generation, ready: restored } = useQuestionSelection();
  const router = useRouter();
  const response = responses.get(questionId);
  const submitting = response?.status === "submitting";
  const graded = response?.status === "graded";
  const correctLabel = graded ? getAlternativeLabel(alternativeIds.indexOf(response.result.correctAlternativeId)) : "";
  const unavailable = response?.status === "failed" && response.reason === "unavailable";
  const ready = restored && response !== undefined &&
    !submitting && !graded && !unavailable && alternativeIds.includes(response.alternativeId);
  const cacheKey = graded ? accountStorageKey(
    resolutionKey({ ...challenge, itemId: questionId }, response.alternativeId, response.result.correctAlternativeId), owner,
  ) : null;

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
    <footer className="mt-6 space-y-4 sm:mt-7">
      <button
        type="button"
        disabled={!ready && !unavailable}
        onClick={() => unavailable ? router.refresh() : void confirm(questionId)}
        className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-3 rounded-sm border border-transparent bg-primary px-5 text-sm font-semibold text-primary-foreground enabled:hover:bg-primary-hover disabled:cursor-default disabled:border-border disabled:bg-transparent disabled:text-muted-foreground motion-safe:transition-colors"
      >
        {submitting ? "Enviando…" : graded ? "Resposta confirmada" : unavailable ? "Atualizar desafio" : "Confirmar resposta"}
        {ready && <ArrowRight className="size-4" aria-hidden="true" />}
      </button>
      <p role="status" className={"flex items-center gap-2 text-sm font-semibold " + messageColor}>
        {graded && (response.result.correct ? <Check className="size-4" aria-hidden="true" /> : <X className="size-4" aria-hidden="true" />)}
        {message}
      </p>
      {graded && cacheKey && (
        <CommentedResolution key={cacheKey} cacheKey={cacheKey} questionId={questionId}
          alternativeId={response.alternativeId} saved={response.result} correctLabel={correctLabel} generation={generation} />
      )}
    </footer>
  );
}

function CommentedResolution({ cacheKey, questionId, alternativeId, saved, correctLabel, generation }: {
  cacheKey: string;
  questionId: string;
  alternativeId: string;
  saved: SavedGrade;
  correctLabel: string;
  generation: number;
}) {
  const [updated, setUpdated] = useState(() => readResolution(cacheKey, saved));
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);
  const retryAfter = useRef(0);
  const presentation = updated ?? (failed ? saved : null);

  async function refreshPresentation() {
    const now = Date.now();
    if (pending.current || (updated && now - updated.updatedAt < presentationMaxAge)) return;
    const cached = readResolution(cacheKey, saved);
    if (cached && (!updated || cached.updatedAt > updated.updatedAt)) {
      setUpdated(cached);
      if (now - cached.updatedAt < presentationMaxAge) return;
    }
    if (now < retryAfter.current) return;

    pending.current = true;
    try {
      // Keep presentation refreshes on the existing grading boundary, without progress metadata.
      const result = await confirmAnswer(questionId, alternativeId);
      if (getAccountProgress().generation !== generation) return;
      if (result.ok && result.itemId === questionId && result.alternativeId === alternativeId &&
          result.correctAlternativeId === saved.correctAlternativeId && result.correct === saved.correct) {
        setUpdated(cacheResolution(cacheKey, result));
        return;
      }
    } catch {
      // The saved attempt remains available when the request fails.
    } finally {
      pending.current = false;
    }
    retryAfter.current = Date.now() + retryDelay;
    setFailed(true);
  }

  return (
    <details className="group border-t-2 border-b border-t-rule border-b-border" onToggle={(event) => {
      if (event.currentTarget.open) void refreshPresentation();
    }}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-semibold text-primary [&::-webkit-details-marker]:hidden">
        Ver resolução comentada
        <ChevronDown className="size-4 shrink-0 group-open:rotate-180 motion-safe:transition-transform" aria-hidden="true" />
      </summary>
      <div className="space-y-4 border-t border-border pt-4 pb-5">
        <h3 className="sr-only">Resolução comentada</h3>
        {presentation ? (
          <>
            <ContentBlocks blocks={getResolutionBlocks(presentation.solution, correctLabel)} images={presentation.images} />
            <p className="text-sm font-semibold">Alternativa correta: {correctLabel}.</p>
          </>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">Carregando resolução…</p>
        )}
      </div>
    </details>
  );
}
