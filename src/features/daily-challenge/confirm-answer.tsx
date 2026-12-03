"use server";

import { resolveContentImages } from "@/components/content/content-image";
import { gradeItem } from "./challenge-access";
import type { SavedGrade } from "./student-progress";

export type ConfirmedAnswer = SavedGrade & { ok: true; itemId: string; alternativeId: string };
export type ConfirmationFailure = "connection" | "validation" | "unavailable";

export async function confirmAnswer(
  questionId: unknown,
  alternativeId: unknown,
): Promise<ConfirmedAnswer | { ok: false; reason: ConfirmationFailure }> {
  if (typeof questionId !== "string" || typeof alternativeId !== "string") return { ok: false, reason: "validation" };
  const result = await gradeItem(questionId, alternativeId);
  if (result.status === "invalid_input") return { ok: false, reason: "validation" };
  if (result.status === "unavailable") return { ok: false, reason: "unavailable" };
  if (result.status !== "ok") return { ok: false, reason: "connection" };

  return { ok: true, itemId: questionId, alternativeId, ...result.value, images: await resolveContentImages(result.value.solution) };
}
