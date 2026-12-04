"use client";

import { Check, X } from "lucide-react";
import { useId, type ReactNode } from "react";
import { useQuestionSelection } from "./question-selection-provider";

export function QuestionAlternativeOption({
  questionId,
  alternativeId,
  label,
  fullRow,
  children,
}: {
  questionId: string;
  alternativeId: string;
  label: string;
  fullRow: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const { responses, choose, ready } = useQuestionSelection();
  const response = responses.get(questionId);
  const checked = response?.alternativeId === alternativeId;
  const graded = response?.status === "graded";
  const locked = !ready || graded || response?.status === "submitting";
  const correct = graded && response.result.correctAlternativeId === alternativeId;
  const incorrect = graded && checked && !correct;
  const feedback = correct ? "Alternativa correta" : incorrect ? "Sua resposta incorreta" : null;
  const color = correct ? "text-success" : incorrect ? "text-destructive" : "text-primary";
  // A caixa da letra é o próprio rádio; a letra fica por cima sem capturar o clique.
  const box = correct ? "border-success bg-success"
    : incorrect ? "border-destructive bg-destructive"
    : "border-input bg-background checked:border-primary checked:bg-primary" + (locked ? "" : " group-hover:border-foreground");
  const letter = correct || incorrect || (checked && !graded) ? "text-background" : "text-foreground";
  const surface = correct ? "bg-success/8"
    : incorrect ? "bg-destructive/8"
    : checked && !graded ? "bg-accent"
    : locked ? "" : "hover:bg-surface";
  const FeedbackIcon = correct ? Check : X;

  return (
    <li className={"group relative isolate flex min-w-0 flex-wrap items-center border-b border-border motion-safe:transition-colors " + surface}>
      <label
        htmlFor={id}
        className={
          "flex min-h-14 shrink-0 items-center ps-1 pe-3 sm:ps-2" +
          (locked ? "" : " cursor-pointer") +
          (fullRow && !locked ? " after:absolute after:inset-0 after:z-10" : "")
        }
      >
        <span className="relative grid size-8 shrink-0 place-items-center">
          <input
            id={id}
            type="radio"
            name={questionId}
            value={alternativeId}
            checked={checked}
            disabled={locked}
            onChange={() => choose(questionId, alternativeId)}
            aria-labelledby={id + "-label " + id + "-content"}
            aria-describedby={feedback ? id + "-feedback" : undefined}
            className={"peer absolute inset-0 z-20 m-0 size-full appearance-none rounded-sm border-[1.5px] enabled:cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-colors forced-colors:border-[CanvasText] forced-colors:forced-color-adjust-none forced-colors:checked:border-[Highlight] forced-colors:checked:bg-[Highlight] " + box}
          />
          <span id={id + "-label"} className={"pointer-events-none relative z-30 font-display text-base leading-none font-bold forced-colors:text-[CanvasText] forced-colors:peer-checked:text-[HighlightText] " + letter}>
            <span className="sr-only">Alternativa </span>
            {label}
          </span>
        </span>
      </label>
      <div id={id + "-content"} className="challenge-alternative-content min-w-0 flex-1 py-3 pe-3 text-[1.0625rem]">
        {children}
      </div>
      {feedback && (
        <p id={id + "-feedback"} className={"flex basis-full items-center gap-1.5 ps-14 pe-3 pb-3 text-sm font-semibold " + color}>
          <FeedbackIcon className="size-4 shrink-0" aria-hidden="true" />
          {feedback}
        </p>
      )}
    </li>
  );
}
