"use client";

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
  const surface = correct ? "rounded-md border-success/55 bg-success/10"
    : incorrect ? "rounded-md border-destructive/55 bg-destructive/10"
    : checked && !graded ? "rounded-md border-primary/65 bg-accent"
    : "border-transparent border-b-border" + (locked ? "" : " hover:bg-surface");

  return (
    <li className={"relative isolate flex min-w-0 flex-wrap items-center border motion-safe:transition-colors " + surface}>
      <label
        htmlFor={id}
        className={
          "flex min-h-11 shrink-0 items-center gap-2.5 px-3" +
          (locked ? "" : " cursor-pointer") +
          (fullRow && !locked ? " after:absolute after:inset-0 after:z-10" : "")
        }
      >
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
          className="relative z-20 size-4 accent-primary enabled:cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
        />
        <span id={id + "-label"} className={"min-w-4 font-semibold tabular-nums " + color}>
          <span className="sr-only">Alternativa </span>
          {label}
          <span aria-hidden="true">.</span>
        </span>
      </label>
      <div id={id + "-content"} className="challenge-alternative-content min-w-0 flex-1 py-2 pr-3">
        {children}
      </div>
      {feedback && (
        <p id={id + "-feedback"} className={"basis-full px-3 pb-2.5 text-xs font-semibold " + color}>
          {feedback}
        </p>
      )}
    </li>
  );
}
