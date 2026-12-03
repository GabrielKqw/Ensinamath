import "server-only";
import { Fragment, type ReactElement } from "react";
import { MathExpression } from "@/components/math/math-expression";
import { MathText } from "@/components/math/math-text";
import type { DailyChallengeBlock } from "@/features/daily-challenge/challenge-models";
import { ContentImage } from "./content-image";
import { ContentTable } from "./content-table";

function renderBlock(block: DailyChallengeBlock): ReactElement {
  switch (block.kind) {
    case "text":
      return (
        <p className="leading-relaxed">
          <MathText text={block.text} />
        </p>
      );
    case "math":
      return <MathExpression latex={block.latex} display />;
    case "image":
      return <ContentImage block={block} />;
    case "table":
      return <ContentTable headers={block.headers} rows={block.rows} />;
  }
}

export function ContentRenderer({ blocks }: { blocks: readonly DailyChallengeBlock[] }) {
  if (blocks.length === 0) return null;

  return (
    <div className="min-w-0 max-w-full space-y-4">
      {blocks.map((block, index) => (
        <Fragment key={index}>{renderBlock(block)}</Fragment>
      ))}
    </div>
  );
}
