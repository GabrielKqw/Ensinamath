import { Fragment } from "react";
import { MathExpression } from "@/components/math/math-expression";
import { MathText } from "@/components/math/math-text";
import type { DailyChallengeBlock } from "@/features/daily-challenge/challenge-models";
import type { ResolutionImages } from "@/features/daily-challenge/student-progress";
import { ContentImageFrame } from "./content-image-frame";
import { ContentSource } from "./content-source";
import { ContentTable } from "./content-table";

function renderBlock(block: DailyChallengeBlock, images: ResolutionImages) {
  switch (block.kind) {
    case "text":
      return <p className="leading-relaxed"><MathText text={block.text} /></p>;
    case "math":
      return <MathExpression latex={block.latex} display />;
    case "table":
      return <ContentTable headers={block.headers} rows={block.rows} />;
    case "image": {
      const { assetId, alt, caption, resource } = block;
      const image = images[assetId] ?? null;
      return (
        <figure data-asset-id={assetId} className="min-w-0">
          <ContentImageFrame key={assetId + Boolean(image)} image={image} alt={alt} />
          <figcaption className="mt-2 text-center text-sm text-muted-foreground">
            {caption && <span className="block"><MathText text={caption} /></span>}
            <ContentSource label={resource.sourceLabel} url={resource.sourceUrl} />
          </figcaption>
        </figure>
      );
    }
  }
}

export function ContentBlocks({ blocks, images }: { blocks: readonly DailyChallengeBlock[]; images: ResolutionImages }) {
  if (blocks.length === 0) return null;
  return (
    <div className="min-w-0 max-w-full space-y-4">
      {blocks.map((block, index) => <Fragment key={index}>{renderBlock(block, images)}</Fragment>)}
    </div>
  );
}

