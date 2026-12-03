import { isUuid, parseGradeItemInput } from "../daily-challenge/challenge-contracts.ts";
import { answerKey, isCivilDate, isElapsedMs, type StudyAnswer } from "../daily-challenge/student-progress.ts";
import { localObject } from "../daily-challenge/local-storage.ts";

type ImportAnswer = Parameters<typeof answerKey>[0] & {
  alternativeId: string;
  correct: boolean;
  elapsedMs: number | null;
};

export type AccountAnswer = Omit<StudyAnswer, "result"> & {
  correct: boolean;
  origin: "server" | "imported";
};

export const importLimit = 100;

export function parseElapsed(value: unknown) {
  return isElapsedMs(value) && value <= 86_400_000 ? value : null;
}

export function parseImport(value: unknown): ImportAnswer[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > importLimit) return null;
  const answers = new Map<string, ImportAnswer>();
  for (const entry of value) {
    const fields = localObject(entry);
    if (!fields || Object.keys(fields).length !== 6) return null;
    const { challengeId, date, itemId, alternativeId, correct, elapsedMs } = fields;
    const input = parseGradeItemInput(itemId, alternativeId);
    if (!isUuid(challengeId) || !isCivilDate(date) || input.status !== "ok" ||
      typeof correct !== "boolean" || (elapsedMs !== null && parseElapsed(elapsedMs) === null)) return null;
    const answer = { challengeId, date, ...input.value, correct, elapsedMs: parseElapsed(elapsedMs) };
    const key = answerKey(answer);
    if (answers.has(key)) return null;
    answers.set(key, answer);
  }
  return [...answers.values()];
}
