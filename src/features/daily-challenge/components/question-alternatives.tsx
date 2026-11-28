import { useId } from "react";
import { ContentRenderer } from "@/components/content/content-renderer";
import type { QuestionAlternative } from "../question";

export function QuestionAlternatives({
  alternatives,
}: {
  alternatives: readonly QuestionAlternative[];
}) {
  const headingId = useId();

  return (
    <div className="mt-6">
      <h3 id={headingId} className="mb-2 text-sm font-semibold">
        Alternativas
      </h3>
      <ol
        aria-labelledby={headingId}
        className="list-outside list-[upper-alpha] divide-y divide-border border-y border-border pl-8"
      >
        {alternatives.map((alternative) => (
          <li key={alternative.id} className="py-2.5 pl-1 marker:font-semibold marker:text-primary">
            <ContentRenderer blocks={alternative.content} />
          </li>
        ))}
      </ol>
    </div>
  );
}
