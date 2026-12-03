import { ContentRenderer } from "@/components/content/content-renderer";
import { splitMathText } from "@/components/math/split-math-text";
import type { DailyChallengeItem } from "../challenge-models";
import { getAlternativeLabel } from "../question-selection";
import { QuestionAlternativeOption } from "./question-alternative-option";

export function QuestionAlternatives({
  questionId,
  alternatives,
}: {
  questionId: string;
  alternatives: DailyChallengeItem["alternatives"];
}) {
  return (
    <fieldset className="mt-6 min-w-0">
      <legend className="mb-2 text-sm font-semibold">
        Alternativas
      </legend>
      <ol role="list" className="divide-y divide-border border-y border-border">
        {alternatives.map((alternative, index) => (
          <QuestionAlternativeOption
            key={alternative.id}
            questionId={questionId}
            alternativeId={alternative.id}
            label={getAlternativeLabel(index)}
            fullRow={alternative.content.every(
              (block) =>
                block.kind === "text" && splitMathText(block.text).every((part) => part.kind === "text"),
            )}
          >
            <ContentRenderer blocks={alternative.content} />
          </QuestionAlternativeOption>
        ))}
      </ol>
    </fieldset>
  );
}
