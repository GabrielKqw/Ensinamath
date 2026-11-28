"use server";

import { gradeAnswer, type AnswerGrade } from "./answer-grading";
import { sampleQuestions } from "./sample-questions";

export async function confirmAnswer(
  questionId: unknown,
  alternativeId: unknown,
): Promise<AnswerGrade> {
  return gradeAnswer(sampleQuestions, questionId, alternativeId);
}
