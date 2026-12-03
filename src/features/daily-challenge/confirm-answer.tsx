"use server";

import type { ReactElement } from "react";
import { ContentRenderer } from "@/components/content/content-renderer";
import { gradeItem } from "./challenge-access";
import type { DailyItemGrade } from "./challenge-models";

export type ConfirmedAnswer = Omit<DailyItemGrade, "solution"> & { ok: true; resolution: ReactElement };
export type ConfirmationFailure = "connection" | "validation" | "unavailable";

export async function confirmAnswer(
  questionId: unknown,
  alternativeId: unknown,
): Promise<ConfirmedAnswer | { ok: false; reason: ConfirmationFailure }> {
  const result = await gradeItem(questionId, alternativeId);
  if (result.status === "invalid_input") return { ok: false, reason: "validation" };
  if (result.status === "unavailable") return { ok: false, reason: "unavailable" };
  if (result.status !== "ok") return { ok: false, reason: "connection" };

  const { solution, ...grade } = result.value;
  return { ok: true, ...grade, resolution: <ContentRenderer blocks={solution} /> };
}
