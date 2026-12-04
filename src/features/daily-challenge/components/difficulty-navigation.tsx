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
      <ul className="grid grid-cols-3">
        {difficultyOptions.map(({ value, label }, index) => {
          const item = challenge.items.find(({ difficulty }) => difficulty === value);
          const response = item && responses.get(item.itemId);
          const { Icon, text, color } = states[response?.status !== "graded" ? "pending" : response.result.correct ? "correct" : "incorrect"];
          return (
          <li key={value} className="min-w-0">
            <Link
              href={{ pathname: "/", query: { difficulty: value } }}
              prefetch={false}
              scroll={false}
              aria-current={value === active ? "page" : undefined}
              aria-describedby={id + value}
              className="group -mb-px flex min-h-13 items-center gap-2 border-b-[3px] border-transparent pt-3 pb-2.5 pe-2 text-sm font-medium text-muted-foreground hover:border-border hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-foreground focus-visible:outline-offset-[-3px] motion-safe:transition-colors sm:gap-2.5"
            >
              <span aria-hidden="true" className="font-display text-lg leading-none font-bold group-aria-[current=page]:text-primary sm:text-xl">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="truncate group-aria-[current=page]:font-semibold">{label}</span>
              <Icon aria-hidden="true" className={"size-3.5 shrink-0 self-center " + color} />
            </Link>
            <span id={id + value} className="sr-only">{text}</span>
          </li>
          );
        })}
      </ul>
    </nav>
  );
}
