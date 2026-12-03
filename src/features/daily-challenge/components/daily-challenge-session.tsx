"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useAccountProgress } from "@/features/account/account-progress";
import type { LocalChallenge } from "../student-progress";
import { DailyScratchpadProvider } from "./daily-scratchpad-provider";
import { QuestionSelectionProvider } from "./question-selection-provider";

export function DailyChallengeSession({ challenge, officialDate, children }: {
  challenge: LocalChallenge | null | undefined;
  officialDate?: string;
  children: ReactNode;
}) {
  const [lastKnown, setLastKnown] = useState(challenge ?? null);
  const account = useAccountProgress();
  // A temporary read failure leaves the last confirmed scope intact.
  const scope = challenge === undefined ? lastKnown : challenge;
  if (scope !== lastKnown) setLastKnown(scope);

  if (!scope) return <DailyScratchpadProvider key={officialDate} date={officialDate}>{children}</DailyScratchpadProvider>;
  return (
    <QuestionSelectionProvider challenge={scope} key={scope.date + ":" + scope.challengeId + ":" + account.generation}>
      <DailyScratchpadProvider date={scope.date} challengeId={scope.challengeId}>{children}</DailyScratchpadProvider>
    </QuestionSelectionProvider>
  );
}

export function DailyChallengeRevalidation() {
  const router = useRouter();

  useEffect(() => {
    const refresh = () => router.refresh();
    const refreshVisible = () => { if (document.visibilityState === "visible") refresh(); };
    const refreshRestored = (event: PageTransitionEvent) => { if (event.persisted) refresh(); };
    const timer = window.setInterval(refreshVisible, 60_000);
    window.addEventListener("popstate", refresh);
    window.addEventListener("pageshow", refreshRestored);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("popstate", refresh);
      window.removeEventListener("pageshow", refreshRestored);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [router]);

  return null;
}
