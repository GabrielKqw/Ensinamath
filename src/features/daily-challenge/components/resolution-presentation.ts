import type { DailyChallengeBlock } from "../challenge-models";

export function getResolutionBlocks(blocks: readonly DailyChallengeBlock[], correctLabel: string) {
  const last = blocks.at(-1);
  if (!correctLabel || last?.kind !== "text" || last.text !== `Alternativa ${correctLabel}.`) return blocks;

  const explanation = blocks.slice(0, -1);
  const hasExplanation = explanation.some((block) => {
    if (block.kind === "text") return block.text.trim() !== "";
    if (block.kind === "math") return block.latex.trim() !== "";
    return true;
  });
  return hasExplanation ? explanation : blocks;
}
