"use server";

import type { ReactElement } from "react";
import { ContentRenderer } from "@/components/content/content-renderer";
import { gradeAnswer, type GradedAnswer } from "./answer-grading";
import { sampleQuestions } from "./sample-questions";

export type ConfirmedAnswer = GradedAnswer & { resolution: ReactElement };

export async function confirmAnswer(
  questionId: unknown,
  alternativeId: unknown,
): Promise<ConfirmedAnswer | { ok: false }> {
  const result = gradeAnswer(sampleQuestions, questionId, alternativeId);
  if (!result.ok) return result;

  const { solution, ...grade } = result;
  return { ...grade, resolution: <ContentRenderer blocks={solution} /> };
}
