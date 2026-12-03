"use server";

import { resolveContentImages } from "@/components/content/content-image";
import { accountConfig } from "@/features/account/auth-server";
import { parseElapsed, parseImport } from "@/features/account/progress-input";
import { issueReceipt } from "@/features/account/progress-receipt";
import { gradeItem } from "./challenge-access";
import { isUuid } from "./challenge-contracts";
import type { SavedGrade } from "./student-progress";

export type ConfirmedAnswer = SavedGrade & { ok: true; itemId: string; alternativeId: string; receipt?: string };
export type ConfirmationFailure = "connection" | "validation" | "unavailable";

export async function confirmAnswer(
  questionId: unknown,
  alternativeId: unknown,
  progress?: { owner: string; challengeId: string; date: string; elapsedMs: number | null },
): Promise<ConfirmedAnswer | { ok: false; reason: ConfirmationFailure }> {
  if (typeof questionId !== "string" || typeof alternativeId !== "string") return { ok: false, reason: "validation" };
  const result = await gradeItem(questionId, alternativeId);
  if (result.status === "invalid_input") return { ok: false, reason: "validation" };
  if (result.status === "unavailable") return { ok: false, reason: "unavailable" };
  if (result.status !== "ok") return { ok: false, reason: "connection" };

  const owner = progress?.owner;
  const answer = progress && isUuid(owner) && accountConfig() && parseImport([{
    itemId: questionId, alternativeId, correct: result.value.correct, challengeId: progress.challengeId,
    date: progress.date, elapsedMs: parseElapsed(progress.elapsedMs),
  }])?.[0];
  const receipt = answer && isUuid(owner) ? issueReceipt(owner, answer) : null;
  return { ok: true, itemId: questionId, alternativeId, ...result.value,
    images: await resolveContentImages(result.value.solution), ...(receipt ? { receipt } : {}) };
}
