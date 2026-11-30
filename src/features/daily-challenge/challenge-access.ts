import "server-only";

import type { DatabasePurpose } from "../../lib/database/config.ts";
import { queryDatabase } from "../../lib/database/server.ts";
import {
  parseGradeItemInput,
  parseGradeItemPayload,
  parseReadTodayPayload,
  type SqlPayloadFailure,
  type SqlPayloadResult,
} from "./challenge-contracts.ts";
import type { DailyChallengePresentation, DailyChallengeResult, DailyItemGrade } from "./challenge-models.ts";

type AccessFailure = SqlPayloadFailure | "database_error";

async function queryPayload<T>(
  purpose: DatabasePurpose,
  sql: string,
  parse: (payload: unknown) => SqlPayloadResult<T>,
  values?: unknown[],
): Promise<DailyChallengeResult<T, AccessFailure>> {
  let result;
  try {
    result = await queryDatabase<{ payload: unknown }>(purpose, sql, values);
  } catch {
    return { status: "database_error" };
  }

  const rows = result?.rows;
  if (!Array.isArray(rows) || rows.length !== 1) return { status: "invalid_payload" };
  const [row] = rows;
  if (!row || typeof row !== "object" || Array.isArray(row)
    || !Object.hasOwn(row, "payload") || Reflect.ownKeys(row).length !== 1) {
    return { status: "invalid_payload" };
  }
  return parse(row.payload);
}

export function readToday(): Promise<DailyChallengeResult<DailyChallengePresentation, AccessFailure>> {
  return queryPayload("read", "SELECT challenge_access.read_today() AS payload", parseReadTodayPayload);
}

export async function gradeItem(itemId: unknown, alternativeId: unknown):
  Promise<DailyChallengeResult<DailyItemGrade, AccessFailure | "invalid_input">> {
  const input = parseGradeItemInput(itemId, alternativeId);
  if (input.status !== "ok") return input;

  const result = await queryPayload("grading", "SELECT challenge_access.grade_item($1::uuid, $2::text) AS payload",
    parseGradeItemPayload, [input.value.itemId, input.value.alternativeId]);
  if (result.status === "ok"
    && result.value.correct !== (result.value.correctAlternativeId === input.value.alternativeId)) {
    return { status: "invalid_payload" };
  }
  return result;
}
