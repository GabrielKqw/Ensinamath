"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { selectAlternative, type QuestionSelections } from "../question-selection";

const QuestionSelectionContext = createContext<{
  selections: QuestionSelections;
  choose: (questionId: string, alternativeId: string) => void;
} | null>(null);

export function QuestionSelectionProvider({ children }: { children: ReactNode }) {
  const [selections, setSelections] = useState<QuestionSelections>(() => new Map());

  function choose(questionId: string, alternativeId: string) {
    setSelections((previous) => selectAlternative(previous, questionId, alternativeId));
  }

  return (
    <QuestionSelectionContext.Provider value={{ selections, choose }}>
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
