import { useId } from "react";
import { ContentRenderer } from "@/components/content/content-renderer";
import { ContentSource } from "@/components/content/content-source";
import type { DailyChallengeAttribution, DailyChallengeItem } from "../challenge-models";
import { difficultyOptions } from "../difficulty";
import { QuestionAlternatives } from "./question-alternatives";

function Attribution({ source }: { source: DailyChallengeAttribution }) {
  const ownQuestion = source.kind === "authorial" && source.author?.trim().toLowerCase() === "roadmath";
  const parts = source.kind === "authorial"
    ? ownQuestion
      ? [source.sourceName?.trim().toLowerCase() === "roadmath" ? undefined : source.sourceName]
      : ["Questão autoral", source.author, source.sourceName]
    : [source.institution, source.examName, source.examYear, source.phase, source.originalReference, source.sourceName, source.author];
  const label = [...new Set(parts.filter((part) => part !== undefined && part !== ""))].join(" · ");
  if (ownQuestion && !label) return null;

  return (
    <p className="mb-2 text-sm text-muted-foreground">
      <ContentSource label={label || "Fonte da questão"} url={source.kind === "external" ? source.officialUrl : undefined} />
    </p>
  );
}

export function ChallengeQuestion({ question }: { question: DailyChallengeItem }) {
  const subjectId = useId();
  const position = difficultyOptions.findIndex(({ value }) => value === question.difficulty) + 1;

  return (
    <article aria-labelledby={subjectId} className="pt-5 sm:pt-7">
      <header className="mb-5 break-words">
        <Attribution source={question.attribution} />
        <h2 id={subjectId} className="flex items-baseline gap-3 font-display text-2xl leading-tight font-bold sm:text-[1.75rem]">
          {position > 0 && <span aria-hidden="true" className="text-primary">{String(position).padStart(2, "0")}</span>}
          <span className="min-w-0">{question.subject}</span>
        </h2>
        {question.subtopic !== question.subject && <p className="mt-1 text-sm text-muted-foreground">{question.subtopic}</p>}
      </header>

      {question.support && (
        <section key={question.support.id} className="mb-5 space-y-2 border-s-2 border-border ps-4" aria-label="Texto de apoio">
          <ContentRenderer blocks={question.support.content} />
          <p className="text-sm text-muted-foreground">
            <ContentSource label={question.support.sourceLabel} url={question.support.sourceUrl} />
          </p>
        </section>
      )}
      <div className="max-w-[72ch] text-[1.0625rem] leading-7">
        <ContentRenderer blocks={question.statement} />
      </div>
      <QuestionAlternatives questionId={question.itemId} alternatives={question.alternatives} />
    </article>
  );
}
