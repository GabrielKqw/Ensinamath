"use client";

import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { accountStorageKey, getAccountProgress, queueAccountAnswer } from "@/features/account/account-progress";
import { confirmAnswer } from "../confirm-answer";
import { updateQuestionResponse, type QuestionResponses } from "../question-selection";
import { cacheResolution, resolutionKey, responsesFor, timerKey, type LocalChallenge } from "../student-progress";
import { elapsedForGrade } from "./question-timer";
import { getAnonymousProgress, saveAnswer, useStudentProgress } from "./use-student-progress";

const QuestionSelectionContext = createContext<{
  responses: QuestionResponses;
  challenge: LocalChallenge;
  owner: string | null;
  generation: number;
  ready: boolean;
  choose: (questionId: string, alternativeId: string) => void;
  confirm: (questionId: string) => Promise<void>;
} | null>(null);

export function QuestionSelectionProvider({ challenge, children }: { challenge: LocalChallenge; children: ReactNode }) {
  const [responses, setResponses] = useState<QuestionResponses>(() => new Map());
  const latest = useRef(responses);
  const activeChallenge = useRef<LocalChallenge | null>(null);
  const progress = useStudentProgress();
  const owner = progress.account.profile?.id ?? null;
  const generation = progress.account.generation;
  const current = new Map(responses);
  for (const { itemId, alternativeId, result } of responsesFor(progress.solutions, challenge)) {
    current.set(itemId, { status: "graded", alternativeId, result });
  }

  useLayoutEffect(() => {
    activeChallenge.current = challenge;
    return () => { activeChallenge.current = null; };
  }, [challenge]);

  function dispatch(questionId: string, event: Parameters<typeof updateQuestionResponse>[2]) {
    const next = updateQuestionResponse(latest.current, questionId, event);
    if (next === latest.current) return false;

    // Lock synchronously, before a second click can see the old React render.
    latest.current = next;
    setResponses(next);
    return true;
  }

  function choose(questionId: string, alternativeId: string) {
    if (progress.ready && getAccountProgress().generation === progress.account.generation) {
      dispatch(questionId, { type: "select", alternativeId });
    }
  }

  async function confirm(questionId: string) {
    const item = challenge.items.find(({ itemId }) => itemId === questionId);
    const alternativeId = latest.current.get(questionId)?.alternativeId;
    if (!progress.ready || !item || !alternativeId || !item.alternativeIds.includes(alternativeId)) return;
    const { date, challengeId } = challenge;
    const identity = { date, challengeId, itemId: questionId };
    const active = () => getAccountProgress().generation === generation && (activeChallenge.current?.items.some((current) => current.itemId === questionId &&
      current.difficulty === item.difficulty && item.alternativeIds.length === current.alternativeIds.length &&
      item.alternativeIds.every((id) => current.alternativeIds.includes(id))) ?? false);
    const saved = owner ? getAccountProgress().solutions : getAnonymousProgress().answers;
    if (responsesFor(saved, challenge).some(({ itemId }) => itemId === questionId)) return;
    if (!dispatch(questionId, { type: "submit" })) return;
    const elapsedMs = elapsedForGrade(accountStorageKey(timerKey(identity), owner));

    try {
      const result = owner
        ? await confirmAnswer(questionId, alternativeId, { owner, date, challengeId, elapsedMs })
        : await confirmAnswer(questionId, alternativeId);
      if (!active()) return;
      if (result.ok && result.itemId === questionId && result.alternativeId === alternativeId &&
          item.alternativeIds.includes(result.correctAlternativeId) &&
          result.correct === (result.correctAlternativeId === alternativeId)) {
        const { correct, correctAlternativeId, solution, images } = result;
        const grade = { correct, correctAlternativeId, solution, images };
        const answer = { ...identity, difficulty: item.difficulty, subject: item.subject, alternativeId, elapsedMs, result: grade };
        if (owner) await queueAccountAnswer(owner, answer, result.receipt ?? null);
        else await saveAnswer(answer, item.alternativeIds, active);
        if (active()) {
          cacheResolution(accountStorageKey(resolutionKey(identity, alternativeId, correctAlternativeId), owner), grade);
          dispatch(questionId, { type: "clear" });
        }
      } else {
        dispatch(questionId, { type: "failed", reason: result.ok ? "connection" : result.reason });
      }
    } catch {
      if (active()) dispatch(questionId, { type: "failed", reason: "connection" });
    }
  }

  return (
    <QuestionSelectionContext.Provider value={{ responses: current, challenge, owner, generation, ready: progress.ready, choose, confirm }}>
      {children}
    </QuestionSelectionContext.Provider>
  );
}

export function useQuestionSelection() {
  const selection = useContext(QuestionSelectionContext);
  if (!selection) {
    throw new Error("Question alternatives require a QuestionSelectionProvider.");
  }
  return selection;
}
