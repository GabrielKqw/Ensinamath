import { MathText } from "@/components/math/math-text";
import type { ImageBlock } from "@/features/daily-challenge/question";
import { resolveContentImage } from "./content-image-assets";
import { ContentImageFrame } from "./content-image-frame";

export function ContentImage({ src, alt, caption }: Omit<ImageBlock, "kind">) {
  const image = resolveContentImage(src);

  return (
    <figure className="min-w-0">
      <ContentImageFrame key={image?.src} image={image} alt={alt} />
      {caption && (
        <figcaption className="mt-2 text-center text-sm text-muted-foreground">
          <MathText text={caption} />
        </figcaption>
      )}
    </figure>
  );
}
