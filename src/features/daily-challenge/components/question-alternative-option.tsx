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
  const { selections, choose } = useQuestionSelection();
  const checked = selections.get(questionId) === alternativeId;

  return (
    <li className="relative isolate flex min-w-0 items-start has-checked:bg-accent/60">
      <label
        htmlFor={id}
        className={
          "flex min-h-11 shrink-0 cursor-pointer items-center gap-2 px-2.5" +
          (fullRow ? " after:absolute after:inset-0 after:z-10" : "")
        }
      >
        <input
          id={id}
          type="radio"
          name={questionId}
          value={alternativeId}
          checked={checked}
          onChange={() => choose(questionId, alternativeId)}
          aria-labelledby={id + "-label " + id + "-content"}
          className="relative z-20 size-4 cursor-pointer accent-primary focus-visible:outline-2 focus-visible:outline-offset-2"
        />
        <span id={id + "-label"} className="font-semibold text-primary">
          <span className="sr-only">Alternativa </span>
          {label}
          <span aria-hidden="true">.</span>
        </span>
      </label>
      <div id={id + "-content"} className="min-w-0 flex-1 py-2.5 pr-3">
        {children}
      </div>
    </li>
  );
}
