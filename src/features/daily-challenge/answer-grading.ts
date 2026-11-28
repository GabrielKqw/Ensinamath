import type { Question, QuestionAnswer } from "./question";

export type GradedAnswer = {
  ok: true;
  correct: boolean;
  correctAlternativeId: string;
};

type AnswerGrade = (GradedAnswer & Pick<QuestionAnswer, "solution">) | { ok: false };

export function gradeAnswer(
  samples: readonly { question: Question; answer: QuestionAnswer }[],
  questionId: unknown,
  alternativeId: unknown,
): AnswerGrade {
  if (
    typeof questionId !== "string" || !questionId.trim() ||
    typeof alternativeId !== "string" || !alternativeId.trim()
  ) {
    return { ok: false };
  }

  const sample = samples.find(({ question }) => question.id === questionId);
  if (!sample?.question.alternatives.some(({ id }) => id === alternativeId)) {
    return { ok: false };
  }

  const { correctAlternativeId } = sample.answer;
  if (!sample.question.alternatives.some(({ id }) => id === correctAlternativeId)) {
    return { ok: false };
  }

  return {
    ok: true,
    correct: alternativeId === correctAlternativeId,
    correctAlternativeId,
    solution: sample.answer.solution,
  };
}
