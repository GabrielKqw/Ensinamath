import { useId } from "react";
import { ContentRenderer } from "@/components/content/content-renderer";
import type { Question, QuestionDifficulty } from "../question";
import { QuestionAlternatives } from "./question-alternatives";

const difficultyLabels: Record<QuestionDifficulty, string> = {
  easy: "Fácil",
  medium: "Média",
  hard: "Difícil",
};

export function ChallengeQuestion({ question }: { question: Question }) {
  const subjectId = useId();

  return (
    <article aria-labelledby={subjectId} className="mt-7 border-t border-border pt-6 sm:mt-8">
      <header className="mb-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
          <span className="rounded-full bg-accent px-2.5 py-1 font-medium text-accent-foreground">
            {difficultyLabels[question.difficulty]}
          </span>
          {question.origin.kind === "authorial" && (
            <span className="text-muted-foreground">Questão autoral</span>
          )}
        </div>
        <h2 id={subjectId} className="mt-3 text-xl font-semibold tracking-tight">
          {question.subject}
        </h2>
      </header>

      <ContentRenderer blocks={question.statement} />
      <QuestionAlternatives alternatives={question.alternatives} />
    </article>
  );
}
