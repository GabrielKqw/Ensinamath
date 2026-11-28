import type { ReactNode } from "react";
import { QuestionSelectionProvider } from "@/features/daily-challenge/components/question-selection-provider";

export default function DailyChallengeLayout({ children }: { children: ReactNode }) {
  return <QuestionSelectionProvider>{children}</QuestionSelectionProvider>;
}
