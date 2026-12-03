import "server-only";
import type { DailyChallengeBlock } from "@/features/daily-challenge/challenge-models";
import { resolveContentImages } from "./content-image";
import { ContentBlocks } from "./content-blocks";

export function ContentRenderer({ blocks }: { blocks: readonly DailyChallengeBlock[] }) {
  if (blocks.some(({ kind }) => kind === "image")) return <ContentWithImages blocks={blocks} />;
  return <ContentBlocks blocks={blocks} images={{}} />;
}

async function ContentWithImages({ blocks }: { blocks: readonly DailyChallengeBlock[] }) {
  return <ContentBlocks blocks={blocks} images={await resolveContentImages(blocks)} />;
}
