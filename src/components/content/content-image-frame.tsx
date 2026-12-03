"use client";

import Image from "next/image";
import { useState } from "react";
import type { resolveContentImage } from "./content-image-assets";

export function ContentImageFrame({
  image,
  alt,
}: {
  image: Awaited<ReturnType<typeof resolveContentImage>>;
  alt: string;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <div
      className="relative mx-auto grid max-w-full place-items-center text-center"
      style={image ? { width: image.width, aspectRatio: image.width / image.height } : undefined}
    >
      {image && !failed ? (
        <Image {...image} unoptimized alt={alt} className="block h-auto w-full" onError={() => setFailed(true)} />
      ) : (
        <p className="px-2 text-sm wrap-anywhere text-muted-foreground">
          Imagem indisponível. {alt}
        </p>
      )}
    </div>
  );
}
