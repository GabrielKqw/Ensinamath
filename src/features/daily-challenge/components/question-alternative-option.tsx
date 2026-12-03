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
  const background = correct ? "bg-success/10"
    : incorrect ? "bg-destructive/10"
    : checked && !graded ? "bg-accent/60" : "";

  return (
    <li className={"relative isolate flex min-w-0 flex-wrap items-start " + background}>
      <label
        htmlFor={id}
        className={
          "flex min-h-11 shrink-0 items-center gap-2 px-2.5" +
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
        <span id={id + "-label"} className={"font-semibold " + color}>
          <span className="sr-only">Alternativa </span>
          {label}
          <span aria-hidden="true">.</span>
        </span>
      </label>
      <div id={id + "-content"} className="min-w-0 flex-1 py-2.5 pr-3">
        {children}
      </div>
      {feedback && (
        <p id={id + "-feedback"} className={"basis-full px-2.5 pb-2 text-sm font-medium " + color}>
          {feedback}
        </p>
      )}
    </li>
  );
}
