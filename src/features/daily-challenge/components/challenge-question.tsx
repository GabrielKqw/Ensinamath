import { useId } from "react";
import { ContentRenderer } from "@/components/content/content-renderer";
import { ContentSource } from "@/components/content/content-source";
import type { DailyChallengeAttribution, DailyChallengeItem } from "../challenge-models";
import { QuestionAlternatives } from "./question-alternatives";

function Attribution({ source }: { source: DailyChallengeAttribution }) {
  const parts = source.kind === "authorial"
    ? ["Questão autoral", source.author, source.sourceName]
    : [source.institution, source.examName, source.examYear, source.phase, source.originalReference, source.sourceName, source.author];
  const label = [...new Set(parts.filter((part) => part !== undefined && part !== ""))].join(" · ") || "Fonte da questão";
  return <ContentSource label={label} url={source.kind === "external" ? source.officialUrl : undefined} />;
}

export function ChallengeQuestion({ question }: { question: DailyChallengeItem }) {
  const subjectId = useId();

  return (
    <article aria-labelledby={subjectId} className="mt-6">
      <header className="mb-4">
        <p className="mb-2 text-sm text-muted-foreground"><Attribution source={question.attribution} /></p>
        <h2 id={subjectId} className="text-xl font-semibold tracking-tight">
          {question.subject}
        </h2>
        {question.subtopic !== question.subject && <p className="mt-1 text-sm text-muted-foreground">{question.subtopic}</p>}
      </header>

      {question.support && (
        <section key={question.support.id} className="mb-4 space-y-2" aria-label="Texto de apoio">
          <ContentRenderer blocks={question.support.content} />
          <p className="text-sm text-muted-foreground">
            <ContentSource label={question.support.sourceLabel} url={question.support.sourceUrl} />
          </p>
        </section>
      )}
      <ContentRenderer blocks={question.statement} />
      <QuestionAlternatives questionId={question.itemId} alternatives={question.alternatives} />
    </article>
  );
}
