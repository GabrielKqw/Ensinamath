import type { gradeItem, readToday } from "../src/features/daily-challenge/challenge-access.ts";
import type {
  DailyChallengeItem,
  DailyChallengePresentation,
  DailyItemGrade,
} from "../src/features/daily-challenge/challenge-models.ts";

type Assert<T extends true> = T;
type ReadResult = Awaited<ReturnType<typeof readToday>>;
type GradeResult = Awaited<ReturnType<typeof gradeItem>>;
type ImageReference = Extract<DailyChallengeItem["statement"][number], { kind: "image" }>;
type ExpectedGradeStatus = "ok" | "unavailable" | "invalid_input" | "invalid_payload" | "database_error";

export type ChallengeModelChecks = [
  Assert<Extract<ReadResult, { status: "ok" }>["value"] extends DailyChallengePresentation ? true : false>,
  Assert<Extract<GradeResult, { status: "ok" }>["value"] extends DailyItemGrade ? true : false>,
  Assert<Exclude<ExpectedGradeStatus, GradeResult["status"]> extends never ? true : false>,
  Assert<Exclude<GradeResult["status"], ExpectedGradeStatus> extends never ? true : false>,
  Assert<Exclude<ReadResult["status"], Exclude<ExpectedGradeStatus, "invalid_input">> extends never ? true : false>,
  Assert<Extract<"solution" | "correctAlternativeId" | "origin", keyof DailyChallengeItem> extends never ? true : false>,
  Assert<Extract<"src" | "objectKey", keyof ImageReference> extends never ? true : false>,
];
