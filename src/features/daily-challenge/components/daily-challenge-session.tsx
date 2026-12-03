"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { DailyScratchpadProvider } from "./daily-scratchpad-provider";
import { QuestionSelectionProvider } from "./question-selection-provider";

export function DailyChallengeSession({ challengeId, children }: { challengeId: string | null | undefined; children: ReactNode }) {
  const [lastKnownId, setLastKnownId] = useState(challengeId);
  // A temporary read failure leaves the last confirmed scope intact.
  const scope = challengeId === undefined ? lastKnownId : challengeId;
  if (scope !== lastKnownId) setLastKnownId(scope);

  return (
    <QuestionSelectionProvider key={scope}>
      <DailyScratchpadProvider>{children}</DailyScratchpadProvider>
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
