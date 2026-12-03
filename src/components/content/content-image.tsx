import { resolveContentImage } from "./content-image-assets";
import type { DailyChallengeBlock } from "@/features/daily-challenge/challenge-models";
import type { ResolutionImages } from "@/features/daily-challenge/student-progress";

export async function resolveContentImages(blocks: readonly DailyChallengeBlock[]): Promise<ResolutionImages> {
  return Object.fromEntries(await Promise.all(blocks.flatMap((block) =>
    block.kind === "image" ? [resolveContentImage(block).then((image) => [block.assetId, image] as const)] : [],
  )));
}
