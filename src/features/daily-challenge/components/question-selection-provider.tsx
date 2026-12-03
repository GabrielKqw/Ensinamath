"use client";

import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { confirmAnswer } from "../confirm-answer";
import { updateQuestionResponse, type QuestionResponses } from "../question-selection";

const QuestionSelectionContext = createContext<{
  responses: QuestionResponses;
  choose: (questionId: string, alternativeId: string) => void;
  confirm: (questionId: string, alternativeIds: readonly string[]) => Promise<void>;
} | null>(null);

export function QuestionSelectionProvider({ children }: { children: ReactNode }) {
  const [responses, setResponses] = useState<QuestionResponses>(() => new Map());
  const latest = useRef(responses);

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

  async function confirm(questionId: string, alternativeIds: readonly string[]) {
    const alternativeId = latest.current.get(questionId)?.alternativeId;
    if (!alternativeId || !alternativeIds.includes(alternativeId)) return;
    if (!dispatch(questionId, { type: "submit" })) return;

    try {
      const result = await confirmAnswer(questionId, alternativeId);
      if (result.ok && alternativeIds.includes(result.correctAlternativeId)) {
        dispatch(questionId, { type: "graded", result });
      } else {
        dispatch(questionId, { type: "failed", reason: result.ok ? "connection" : result.reason });
      }
    } catch {
      dispatch(questionId, { type: "failed", reason: "connection" });
    }
  }

  return (
    <QuestionSelectionContext.Provider value={{ responses, choose, confirm }}>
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
