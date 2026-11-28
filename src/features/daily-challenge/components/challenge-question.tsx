import { useId } from "react";
import { ContentRenderer } from "@/components/content/content-renderer";
import type { Question } from "../question";
import { QuestionAlternatives } from "./question-alternatives";

export function ChallengeQuestion({ question }: { question: Question }) {
  const subjectId = useId();

  return (
    <article aria-labelledby={subjectId} className="mt-6">
      <header className="mb-4">
        {question.origin.kind === "authorial" && (
          <p className="mb-2 text-sm text-muted-foreground">Questão autoral</p>
        )}
        <h2 id={subjectId} className="text-xl font-semibold tracking-tight">
          {question.subject}
        </h2>
      </header>

      <ContentRenderer blocks={question.statement} />
      <QuestionAlternatives questionId={question.id} alternatives={question.alternatives} />
    </article>
  );
}
