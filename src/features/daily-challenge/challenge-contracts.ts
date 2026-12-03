import { hasTableShape } from "../../components/content/table-shape.ts";
import type {
  DailyChallengeAttribution,
  DailyChallengeBlock,
  DailyChallengeImageReference,
  DailyChallengeItem,
  DailyChallengePresentation,
  DailyChallengeResult,
  DailyItemGrade,
} from "./challenge-models.ts";
import type { QuestionDifficulty } from "./question.ts";

export type ReadTodayPayload = DailyChallengePresentation;
export type GradeItemPayload = DailyItemGrade;

export interface GradeItemInput {
  itemId: string;
  alternativeId: string;
}

export type SqlPayloadFailure = "unavailable" | "invalid_payload";
export type SqlPayloadResult<T> = DailyChallengeResult<T, SqlPayloadFailure>;

const orderedDifficulties = ["easy", "medium", "hard"] as const satisfies readonly QuestionDifficulty[];
const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const alternativeIdMaxBytes = 256;
const utf8 = new TextEncoder();
const invalidPayload = Symbol();

function requireShape(condition: unknown): asserts condition {
  if (!condition) throw invalidPayload;
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && value.length === 36 && uuidPattern.test(value);
}

function isAlternativeId(value: unknown): value is string {
  return typeof value === "string" && value.length <= alternativeIdMaxBytes
    && /[^\p{White_Space}\uFEFF]/u.test(value) && !value.includes("\0") && value.isWellFormed()
    && utf8.encode(value).length <= alternativeIdMaxBytes;
}

export function parseGradeItemInput(itemId: unknown, alternativeId: unknown):
  DailyChallengeResult<GradeItemInput, "invalid_input"> {
  if (!isUuid(itemId) || !isAlternativeId(alternativeId)) return { status: "invalid_input" };
  return { status: "ok", value: { itemId, alternativeId } };
}

function objectValue(value: unknown): Record<string, unknown> {
  requireShape(typeof value === "object" && value !== null);
  const prototype: unknown = Object.getPrototypeOf(value);
  requireShape(prototype === Object.prototype || prototype === null);
  for (const field of Object.values(Object.getOwnPropertyDescriptors(value))) {
    requireShape(Object.hasOwn(field, "value"));
  }
  return value as Record<string, unknown>;
}

function requireKeys(value: Record<string, unknown>, allowed: readonly string[]) {
  requireShape(Reflect.ownKeys(value).every((key) => typeof key === "string" && allowed.includes(key)));
}

function arrayValue(value: unknown): unknown[] {
  requireShape(Array.isArray(value) && Reflect.ownKeys(value).length === value.length + 1);
  return Array.from({ length: value.length }, (_, index) => {
    const element = Object.getOwnPropertyDescriptor(value, index);
    requireShape(element && Object.hasOwn(element, "value"));
    return element.value as unknown;
  });
}

function textValue(value: unknown): string {
  requireShape(typeof value === "string");
  return value;
}

function nonBlankText(value: unknown): string {
  const text = textValue(value);
  // ASCII whitespace is rejected by the SQL check independently of the database locale.
  requireShape(/[^ \t\n\r\f\v]/.test(text));
  return text;
}

function int32(value: unknown): number {
  requireShape(typeof value === "number" && Number.isInteger(value) && value >= -2147483648 && value <= 2147483647);
  return value;
}

function parseImage(block: Record<string, unknown>): DailyChallengeImageReference {
  requireKeys(block, ["kind", "assetId", "alt", "caption", "resource"]);
  const { assetId, alt, caption } = block;
  requireShape(isUuid(assetId));
  const resource = objectValue(block.resource);
  requireKeys(resource, ["mimeType", "width", "height", "sourceLabel", "sourceUrl"]);
  const width = int32(resource.width);
  const height = int32(resource.height);
  requireShape(width > 0 && height > 0);
  return {
    kind: "image", assetId, alt: textValue(alt),
    ...(Object.hasOwn(block, "caption") ? { caption: textValue(caption) } : {}),
    resource: {
      mimeType: nonBlankText(resource.mimeType), width, height, sourceLabel: nonBlankText(resource.sourceLabel),
      ...(Object.hasOwn(resource, "sourceUrl") ? { sourceUrl: textValue(resource.sourceUrl) } : {}),
    },
  };
}

function parseBlock(value: unknown): DailyChallengeBlock {
  const block = objectValue(value);
  switch (block.kind) {
    case "text":
      requireKeys(block, ["kind", "text"]);
      return { kind: "text", text: textValue(block.text) };
    case "math":
      requireKeys(block, ["kind", "latex"]);
      return { kind: "math", latex: textValue(block.latex) };
    case "table": {
      requireKeys(block, ["kind", "headers", "rows"]);
      const headers = arrayValue(block.headers).map(textValue);
      const rows = arrayValue(block.rows).map((row) => arrayValue(row).map(textValue));
      requireShape(hasTableShape(headers, rows));
      return { kind: "table", headers, rows };
    }
    case "image":
      return parseImage(block);
    default:
      throw invalidPayload;
  }
}

function parseContent(value: unknown): DailyChallengeBlock[] {
  const blocks = arrayValue(value);
  requireShape(blocks.length > 0);
  return blocks.map(parseBlock);
}

function parseAttribution(value: unknown): DailyChallengeAttribution {
  const attribution = objectValue(value);
  const commonKeys = ["kind", "author", "sourceName"];
  const { kind } = attribution;
  requireShape(kind === "authorial" || kind === "external");
  requireKeys(attribution, kind === "authorial" ? commonKeys : [
    ...commonKeys, "institution", "examName", "examYear", "phase", "originalReference", "officialUrl",
  ]);
  const author = Object.hasOwn(attribution, "author") ? textValue(attribution.author) : undefined;
  const legacyAuthor = author?.toLowerCase() === "ensinamath" ||
    author === "EnsinaMath · questões autorais produzidas com assistência de IA";
  const publicAuthor = kind === "authorial" && legacyAuthor ? "RoadMath" : author;
  const source = {
    ...(publicAuthor !== undefined ? { author: publicAuthor } : {}),
    ...(Object.hasOwn(attribution, "sourceName") ? { sourceName: textValue(attribution.sourceName) } : {}),
  };
  if (kind === "authorial") return { kind, ...source };
  return {
    kind, ...source,
    ...(Object.hasOwn(attribution, "institution") ? { institution: textValue(attribution.institution) } : {}),
    ...(Object.hasOwn(attribution, "examName") ? { examName: textValue(attribution.examName) } : {}),
    ...(Object.hasOwn(attribution, "examYear") ? { examYear: int32(attribution.examYear) } : {}),
    ...(Object.hasOwn(attribution, "phase") ? { phase: textValue(attribution.phase) } : {}),
    ...(Object.hasOwn(attribution, "originalReference") ? { originalReference: textValue(attribution.originalReference) } : {}),
    ...(Object.hasOwn(attribution, "officialUrl") ? { officialUrl: textValue(attribution.officialUrl) } : {}),
  };
}

function parseSupport(value: unknown): DailyChallengeItem["support"] {
  if (value === null) return null;
  const support = objectValue(value);
  requireKeys(support, ["id", "content", "sourceLabel", "sourceUrl"]);
  const { id, sourceUrl } = support;
  requireShape(isUuid(id));
  return {
    id, content: parseContent(support.content), sourceLabel: nonBlankText(support.sourceLabel),
    sourceUrl: sourceUrl === null ? null : textValue(sourceUrl),
  };
}

function parseItem(value: unknown, difficulty: QuestionDifficulty): DailyChallengeItem {
  const item = objectValue(value);
  requireKeys(item, ["itemId", "difficulty", "subjectId", "subject", "subtopic", "statement", "attribution", "alternatives", "support"]);
  const { itemId, subjectId } = item;
  requireShape(isUuid(itemId) && item.difficulty === difficulty);
  requireShape(!Object.hasOwn(item, "subjectId") ||
    (typeof subjectId === "string" && /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/.test(subjectId)));
  const rawAlternatives = arrayValue(item.alternatives);
  requireShape(rawAlternatives.length >= 2 && rawAlternatives.length <= 5);
  const alternatives = rawAlternatives.map((value) => {
    const alternative = objectValue(value);
    requireKeys(alternative, ["id", "content"]);
    const { id } = alternative;
    requireShape(isAlternativeId(id));
    return { id, content: parseContent(alternative.content) };
  });
  requireShape(new Set(alternatives.map(({ id }) => id)).size === alternatives.length);
  return {
    itemId, difficulty,
    ...(typeof subjectId === "string" ? { subjectId } : {}),
    subject: nonBlankText(item.subject), subtopic: nonBlankText(item.subtopic),
    statement: parseContent(item.statement), attribution: parseAttribution(item.attribution),
    alternatives, support: parseSupport(item.support),
  };
}

function parseCivilDate(value: unknown): string {
  const date = textValue(value);
  requireShape(/^\d{4}-\d{2}-\d{2}$/.test(date) && !date.startsWith("0000"));
  const calendarDate = new Date(`${date}T00:00:00.000Z`);
  requireShape(Number.isFinite(calendarDate.getTime()) && calendarDate.toISOString().slice(0, 10) === date);
  return date;
}

function parseSqlPayload<T>(raw: unknown, parse: (value: unknown) => T): SqlPayloadResult<T> {
  if (raw === null) return { status: "unavailable" };
  try {
    return { status: "ok", value: parse(raw) };
  } catch {
    return { status: "invalid_payload" };
  }
}

export function parseReadTodayPayload(raw: unknown): SqlPayloadResult<ReadTodayPayload> {
  return parseSqlPayload(raw, (value) => {
    const payload = objectValue(value);
    requireKeys(payload, ["challengeId", "date", "items"]);
    const { challengeId } = payload;
    requireShape(isUuid(challengeId));
    const rawItems = arrayValue(payload.items);
    requireShape(rawItems.length === orderedDifficulties.length);
    const items = orderedDifficulties.map((difficulty, index) => parseItem(rawItems[index], difficulty));
    requireShape(new Set(items.map(({ itemId }) => itemId.toLowerCase())).size === items.length);
    return { challengeId, date: parseCivilDate(payload.date), items };
  });
}

export function parseGradeItemPayload(raw: unknown): SqlPayloadResult<GradeItemPayload> {
  return parseSqlPayload(raw, (value) => {
    const payload = objectValue(value);
    requireKeys(payload, ["correct", "correctAlternativeId", "solution"]);
    const { correct, correctAlternativeId } = payload;
    requireShape(typeof correct === "boolean" && isAlternativeId(correctAlternativeId));
    return { correct, correctAlternativeId, solution: parseContent(payload.solution) };
  });
}
