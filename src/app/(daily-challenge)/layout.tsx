import type { ReactNode } from "react";
import { DailyChallengeRevalidation } from "@/features/daily-challenge/components/daily-challenge-session";

export default function DailyChallengeLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <DailyChallengeRevalidation />
      {children}
    </>
  );
}
