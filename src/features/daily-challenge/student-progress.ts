import { isUuid, parseGradeItemInput, parseGradeItemPayload } from "./challenge-contracts.ts";
import type { DailyItemGrade } from "./challenge-models.ts";
import { difficultyOptions } from "./difficulty.ts";
import { decodeLocal, localObject, readLocal, writeLocal } from "./local-storage.ts";
import type { QuestionDifficulty } from "./question.ts";

type ResolutionImage = { src: string; width: number; height: number };
export type ResolutionImages = Readonly<Record<string, ResolutionImage | null>>;

export type SavedGrade = DailyItemGrade & { images: ResolutionImages };
export type ResolutionPresentation = Pick<SavedGrade, "solution" | "images">;
type StudySubject = { id: string; label: string };
export type LocalChallenge = {
  challengeId: string;
  date: string;
  items: readonly { itemId: string; difficulty: QuestionDifficulty; alternativeIds: readonly string[]; subject?: StudySubject }[];
};

export type StudyAnswer = Pick<LocalChallenge, "challengeId" | "date"> & {
  itemId: string;
  difficulty: QuestionDifficulty;
  alternativeId: string;
  elapsedMs: number | null;
  subject?: StudySubject;
  origin?: "server" | "imported";
  result: Pick<SavedGrade, "correct">;
};

export type SavedAnswer = StudyAnswer & { result: SavedGrade };

export const answerPrefix = "ensinamath:answer:";
export const timerPrefix = "ensinamath:timer:";
export const reviewCriteria = { minimumAnswers: 3, accuracyPercent: 60 };

export function answerKey({ date, challengeId, itemId }: Pick<SavedAnswer, "date" | "challengeId" | "itemId">) {
  return answerPrefix + [date, challengeId, itemId].join(":");
}

export function timerKey(identity: Parameters<typeof answerKey>[0]) {
  return timerPrefix + answerKey(identity).slice(answerPrefix.length);
}

export function resolutionKey(identity: Parameters<typeof answerKey>[0], alternativeId: string, correctAlternativeId: string) {
  return "ensinamath:resolution:" + JSON.stringify([answerKey(identity), alternativeId, correctAlternativeId]);
}

export function readResolution(key: string, saved: SavedGrade, storage?: Parameters<typeof readLocal>[1]) {
  const entry = localObject(readLocal(key, storage));
  if (!entry || !isElapsedMs(entry.updatedAt)) return null;
  const grade = parseGradeItemPayload({
    correct: saved.correct, correctAlternativeId: saved.correctAlternativeId, solution: entry.solution,
  });
  const images = grade.status === "ok" ? readResolutionImages(grade.value.solution, entry.images) : null;
  if (grade.status !== "ok" || !images) return null;
  return { updatedAt: entry.updatedAt, solution: grade.value.solution, images };
}

export function cacheResolution(key: string, { solution, images }: ResolutionPresentation, storage?: Parameters<typeof writeLocal>[2]) {
  const entry = { updatedAt: Date.now(), solution, images };
  writeLocal(key, entry, storage);
  return entry;
}

function civilDay(date: string) {
  return Date.parse(date + "T00:00:00Z") / 86_400_000;
}

export function isCivilDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith("0000") &&
    Number.isFinite(civilDay(value)) && new Date(civilDay(value) * 86_400_000).toISOString().slice(0, 10) === value;
}

export function isElapsedMs(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function readSubject(raw: unknown): StudySubject | null {
  const fields = localObject(raw);
  if (!fields) return null;
  const { label, id } = fields;
  if (typeof label !== "string" || !label.trim()) return null;
  return typeof id === "string" && /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/.test(id) ? { id, label } : null;
}

export function validateSavedAnswer(key: string, raw: unknown): SavedAnswer | null {
  const answer = localObject(raw);
  if (!answer) return null;
  const { challengeId, date, itemId, difficulty, alternativeId, elapsedMs } = answer;
  if (!isUuid(challengeId) || !isCivilDate(date) || !isUuid(itemId) ||
      key !== answerKey({ date, challengeId, itemId })) return null;

  const input = parseGradeItemInput(itemId, alternativeId);
  const option = difficultyOptions.find(({ value }) => value === difficulty);
  const result = localObject(answer.result);
  if (!result || !option || input.status !== "ok") return null;
  const { correct, correctAlternativeId, solution } = result;
  const grade = parseGradeItemPayload({ correct, correctAlternativeId, solution });
  if (grade.status !== "ok" || correct !== (correctAlternativeId === input.value.alternativeId)) return null;

  const images = readResolutionImages(grade.value.solution, result.images);
  if (!images) return null;

  const subject = readSubject(answer.subject);
  return { challengeId, date, itemId, difficulty: option.value, alternativeId: input.value.alternativeId,
    elapsedMs: isElapsedMs(elapsedMs) ? elapsedMs : null, ...(subject ? { subject } : {}),
    result: { ...grade.value, images } };
}

function readResolutionImages(solution: SavedGrade["solution"], raw: unknown) {
  const rawImages = localObject(raw);
  if (!rawImages) return null;
  const images: Record<string, ResolutionImage | null> = {};
  for (const block of solution) {
    if (block.kind !== "image") continue;
    const image = localObject(rawImages[block.assetId]);
    const { width, height } = block.resource;
    images[block.assetId] = image && image.width === width && image.height === height &&
      typeof image.src === "string" && /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(image.src)
      ? { src: image.src, width, height } : null;
  }

  return images;
}

export function decodeAnswer(key: string, raw: string | null) {
  return validateSavedAnswer(key, decodeLocal(raw));
}

export function persistAnswer(answer: SavedAnswer, storage?: Parameters<typeof writeLocal>[2]) {
  const key = answerKey(answer);
  if (writeLocal(key, answer, storage)) return true;
  // shortcut: keep the correction under quota pressure, move large figures to separate storage if needed.
  if (!Object.values(answer.result.images).some(Boolean)) return false;
  return writeLocal(key, { ...answer, result: { ...answer.result, images: {} } }, storage);
}

export function responsesFor(answers: ReadonlyMap<string, SavedAnswer>, challenge: LocalChallenge) {
  return challenge.items.flatMap((item) => {
    const answer = answers.get(answerKey({ ...challenge, itemId: item.itemId }));
    return answer && answer.difficulty === item.difficulty && item.alternativeIds.includes(answer.alternativeId) &&
      item.alternativeIds.includes(answer.result.correctAlternativeId) ? [answer] : [];
  });
}

export function summarizeProgress(answers: Iterable<StudyAnswer>, officialDate: string, scope: "local" | "account" = "local") {
  const byDifficulty = {
    easy: { total: 0, correct: 0 },
    medium: { total: 0, correct: 0 },
    hard: { total: 0, correct: 0 },
  };
  const seen = new Set<string>();
  const dates = new Map<string, { date: string; total: number; correct: number; completed: boolean; imported?: number }>();
  const challenges = new Map<string, { date: string; results: Map<QuestionDifficulty, boolean> }>();
  const subjects = new Map<string, { key: string; label: string; date: string; total: number; correct: number }>();
  const time = {
    total: { count: 0, totalMs: 0 },
    byDifficulty: {
      easy: { count: 0, totalMs: 0 },
      medium: { count: 0, totalMs: 0 },
      hard: { count: 0, totalMs: 0 },
    },
  };
  let correct = 0;
  let total = 0;
  let withoutSubject = 0;
  for (const answer of answers) {
    if (answer.date > officialDate) continue;
    if (scope === "account" && !answer.origin) continue;
    const key = answerKey(answer);
    if (seen.has(key)) continue;
    seen.add(key);
    const { date, difficulty, result, subject, elapsedMs } = answer;
    const daily = dates.get(date) ?? { date, total: 0, correct: 0, completed: false };
    dates.set(date, daily);
    if (answer.origin === "imported") {
      daily.imported = (daily.imported ?? 0) + 1;
      continue;
    }
    const hit = Number(result.correct);
    total++;
    correct += hit;
    byDifficulty[difficulty].total++;
    byDifficulty[difficulty].correct += hit;

    daily.total++;
    daily.correct += hit;

    const dayKey = date + ":" + answer.challengeId;
    const challenge = challenges.get(dayKey) ?? { date, results: new Map() };
    if (!challenge.results.has(difficulty)) challenge.results.set(difficulty, result.correct);
    challenges.set(dayKey, challenge);

    if (subject) {
      const key = subject.id;
      const entry = subjects.get(key) ?? { key, label: subject.label, date, total: 0, correct: 0 };
      if (date > entry.date) {
        entry.date = date;
        entry.label = subject.label;
      }
      entry.total++;
      entry.correct += hit;
      subjects.set(key, entry);
    } else {
      withoutSubject++;
    }
    if (isElapsedMs(elapsedMs)) {
      time.total.count++;
      time.total.totalMs += elapsedMs;
      time.byDifficulty[difficulty].count++;
      time.byDifficulty[difficulty].totalMs += elapsedMs;
    }
  }

  const perfectDates = new Set<string>();
  for (const { date, results } of challenges.values()) {
    if (results.size !== difficultyOptions.length) continue;
    dates.get(date)!.completed = true;
    if ([...results.values()].every(Boolean)) perfectDates.add(date);
  }
  const byDate = [...dates.values()].sort((a, b) => b.date.localeCompare(a.date));
  const completed = byDate.filter((day) => day.completed).map((day) => day.date);
  const bySubject = [...subjects.values()]
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"))
    .map(({ key, label, total, correct }) => ({
      key, label, total, correct,
      review: total >= reviewCriteria.minimumAnswers && correct * 100 < total * reviewCriteria.accuracyPercent,
    }));
  const today = civilDay(officialDate);
  let previous = today + 2;
  let run = 0;
  let best = 0;
  let current = 0;
  let currentRun = false;
  for (const date of completed) {
    const day = civilDay(date);
    if (previous - day !== 1) {
      run = 0;
      currentRun = today - day <= 1;
    }
    run++;
    if (currentRun) current = run;
    best = Math.max(best, run);
    previous = day;
  }

  return { completed: completed.length, perfectChallenges: perfectDates.size, total, correct,
    accuracy: total ? correct / total : null, byDifficulty, bySubject, withoutSubject, byDate,
    time, streak: { current, best } };
}

