import Link from "next/link";
import { difficultyOptions } from "../difficulty";
import type { QuestionDifficulty } from "../question";

export function DifficultyNavigation({ active }: { active: QuestionDifficulty }) {
  return (
    <nav aria-label="Dificuldade do desafio" className="mt-6 border-b border-border">
      <ul className="flex gap-1 sm:gap-2">
        {difficultyOptions.map(({ value, label }) => (
          <li key={value}>
            <Link
              href={{ pathname: "/", query: { difficulty: value } }}
              scroll={false}
              aria-current={value === active ? "page" : undefined}
              className="inline-flex min-h-11 min-w-11 items-center justify-center border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:font-semibold aria-[current=page]:text-primary"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
