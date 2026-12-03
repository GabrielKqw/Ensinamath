import { MathText } from "@/components/math/math-text";
import type { DailyChallengeImageReference } from "@/features/daily-challenge/challenge-models";
import { ContentSource } from "./content-source";
import { resolveContentImage } from "./content-image-assets";
import { ContentImageFrame } from "./content-image-frame";

export async function ContentImage({ block }: { block: DailyChallengeImageReference }) {
  const { assetId, alt, caption, resource } = block;
  const image = await resolveContentImage(block);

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
