"use client";

import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { confirmAnswer } from "../confirm-answer";
import { updateQuestionResponse, type QuestionResponses } from "../question-selection";
import { responsesFor, timerKey, type LocalChallenge } from "../student-progress";
import { elapsedForGrade } from "./question-timer";
import { getStudentProgress, saveAnswer, useStudentProgress } from "./use-student-progress";

const QuestionSelectionContext = createContext<{
  responses: QuestionResponses;
  challenge: LocalChallenge;
  ready: boolean;
  choose: (questionId: string, alternativeId: string) => void;
  confirm: (questionId: string) => Promise<void>;
} | null>(null);

export function QuestionSelectionProvider({ challenge, children }: { challenge: LocalChallenge; children: ReactNode }) {
  const [responses, setResponses] = useState<QuestionResponses>(() => new Map());
  const latest = useRef(responses);
  const activeChallenge = useRef<LocalChallenge | null>(null);
  const progress = useStudentProgress();
  const current = new Map(responses);
  for (const { itemId, alternativeId, result } of responsesFor(progress.answers, challenge)) {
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
    dispatch(questionId, { type: "select", alternativeId });
  }

  async function confirm(questionId: string) {
    const item = challenge.items.find(({ itemId }) => itemId === questionId);
    const alternativeId = latest.current.get(questionId)?.alternativeId;
    if (!progress.ready || !item || !alternativeId || !item.alternativeIds.includes(alternativeId)) return;
    const { date, challengeId } = challenge;
    const identity = { date, challengeId, itemId: questionId };
    const active = () => activeChallenge.current?.items.some((current) => current.itemId === questionId &&
      current.difficulty === item.difficulty && item.alternativeIds.length === current.alternativeIds.length &&
      item.alternativeIds.every((id) => current.alternativeIds.includes(id))) ?? false;
    if (responsesFor(getStudentProgress().answers, challenge).some(({ itemId }) => itemId === questionId)) return;
    if (!dispatch(questionId, { type: "submit" })) return;
    const elapsedMs = elapsedForGrade(timerKey(identity));

    try {
      const result = await confirmAnswer(questionId, alternativeId);
      if (!active()) return;
      if (result.ok && result.itemId === questionId && result.alternativeId === alternativeId &&
          item.alternativeIds.includes(result.correctAlternativeId) &&
          result.correct === (result.correctAlternativeId === alternativeId)) {
        const { correct, correctAlternativeId, solution, images } = result;
        const grade = { correct, correctAlternativeId, solution, images };
        await saveAnswer({ ...identity, difficulty: item.difficulty, subject: item.subject, alternativeId,
          elapsedMs, result: grade }, item.alternativeIds, active);
        if (active()) dispatch(questionId, { type: "clear" });
      } else {
        dispatch(questionId, { type: "failed", reason: result.ok ? "connection" : result.reason });
      }
    } catch {
      if (active()) dispatch(questionId, { type: "failed", reason: "connection" });
    }
  }

  return (
    <QuestionSelectionContext.Provider value={{ responses: current, challenge, ready: progress.ready, choose, confirm }}>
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
