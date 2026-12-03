"use client";

import { Check, Minus, X } from "lucide-react";
import Link from "next/link";
import { useId } from "react";
import { difficultyOptions } from "../difficulty";
import type { QuestionDifficulty } from "../question";
import { useQuestionSelection } from "./question-selection-provider";

const states = {
  pending: { Icon: Minus, text: "Ainda não respondida", color: "text-muted-foreground" },
  correct: { Icon: Check, text: "Resposta correta", color: "text-success" },
  incorrect: { Icon: X, text: "Resposta incorreta", color: "text-destructive" },
};

export function DifficultyNavigation({ active }: { active: QuestionDifficulty }) {
  const id = useId();
  const { challenge, responses } = useQuestionSelection();
  return (
    <nav aria-label="Dificuldade do desafio">
      <ul className="flex gap-3 sm:gap-5">
        {difficultyOptions.map(({ value, label }) => {
          const item = challenge.items.find(({ difficulty }) => difficulty === value);
          const response = item && responses.get(item.itemId);
          const { Icon, text, color } = states[response?.status !== "graded" ? "pending" : response.result.correct ? "correct" : "incorrect"];
          return (
          <li key={value}>
            <Link
              href={{ pathname: "/", query: { difficulty: value } }}
              prefetch={false}
              scroll={false}
              aria-current={value === active ? "page" : undefined}
              aria-describedby={id + value}
              className="-mb-px inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 border-b-2 border-transparent px-2 text-sm font-medium text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:font-semibold aria-[current=page]:text-primary focus-visible:outline-offset-[-3px] motion-safe:transition-colors sm:px-3"
            >
              {label}
              <Icon aria-hidden="true" className={"size-3.5 shrink-0 " + color} />
            </Link>
            <span id={id + value} className="sr-only">{text}</span>
          </li>
          );
        })}
      </ul>
    </nav>
  );
}
