import type { ReactNode } from "react";
import { DailyScratchpadProvider } from "@/features/daily-challenge/components/daily-scratchpad-provider";
import { QuestionSelectionProvider } from "@/features/daily-challenge/components/question-selection-provider";

export default function DailyChallengeLayout({ children }: { children: ReactNode }) {
  return (
    <QuestionSelectionProvider>
      <DailyScratchpadProvider>{children}</DailyScratchpadProvider>
    </QuestionSelectionProvider>
  );
}
