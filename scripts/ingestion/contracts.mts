import { createHash } from "node:crypto";
import vocabulary from "../../docs/editorial/mathematical-taxonomy-v1.0.json" with { type: "json" };
import { hasTableShape } from "../../src/components/content/table-shape.ts";
import { renderMath } from "../../src/components/math/render-math.ts";
import { splitMathText } from "../../src/components/math/split-math-text.ts";
import { parseGradeItemInput } from "../../src/features/daily-challenge/challenge-contracts.ts";
import type { MathBlock, QuestionDifficulty, TableBlock, TextBlock } from "../../src/features/daily-challenge/question.ts";

export type Evidence = { evidence: string; reviewer: string; reviewedAt: string };
const mathReviewMethods = ["human", "ai_assisted", "computational"] as const;
type MathReviewMethod = typeof mathReviewMethods[number];
type MathReview = (Evidence & { methods?: MathReviewMethod[] }) | {
  evidence: string;
  methods: Exclude<MathReviewMethod, "human">[];
  reviewer?: never;
  reviewedAt?: never;
};
type FullRetention = Evidence & { kind: "full"; basis: "authorized" | "public_domain" };
type Retention = FullRetention | { kind: "metadata_only"; reason: string; reviewer: string };
type FullOccurrence = OccurrenceV1 & { retention: FullRetention };
type ImageBlock = { kind: "image"; assetId: string; alt: string; caption?: string };
export type Block = TextBlock | MathBlock | TableBlock | ImageBlock;
export type Alternative = { id: string; content: Block[] };

export interface OccurrenceV1 {
  version: 1;
  documentId: string;
  edition: string;
  reference: string;
  documentSha256?: string;
  pages?: number[];
  retention: Retention;
}

export interface ExtractedItemV1 {
  version: 1;
  occurrence: FullOccurrence;
  statement: Block[];
  alternatives: Alternative[];
  support?: Block[];
  fragments: {
    page: number;
    bounds: [number, number, number, number];
    method: "text" | "ocr" | "manual";
    tool: string;
  }[];
}

type PublicationEvidence = Evidence & { publicationAllowed: true };
type ExternalSource = {
  author?: string;
  institution?: string;
  examName?: string;
  examYear?: number;
  phase?: string;
  originalReference: string;
  officialUrl?: string;
};
type Source = PublicationEvidence & { sourceName?: string } & (
  | { kind: "authorial"; author: string; adaptation?: never }
  | (ExternalSource & { kind: "external_original"; adaptation?: never })
  | (ExternalSource & { kind: "external_adapted"; adaptation: { changes: string; evidence: string } })
);
type Support = PublicationEvidence & { id: string; content: Block[]; sourceLabel: string; sourceUrl?: string };
type Asset = PublicationEvidence & {
  id: string;
  visibility: "presentation" | "solution_only";
  objectKey: string;
  mimeType: "image/png" | "image/jpeg" | "image/webp";
  width: number;
  height: number;
  sha256: string;
  sourceLabel: string;
  sourceUrl?: string;
};
export type DifficultyScore = 0 | 1 | 2 | 3;

export interface ReviewedItemV1 {
  version: 1;
  occurrence: FullOccurrence;
  difficulty: QuestionDifficulty;
  primarySubtopicId: string;
  secondarySubtopicIds: string[];
  statement: Block[];
  alternatives: Alternative[];
  correctAlternativeId: string;
  solution: Block[];
  source: Source;
  mathReview: MathReview;
  review: {
    duplicateEvidence: string;
    previewEvidence: string;
    independentAlternativeId: string;
    independentEvidence: string;
    officialOutcome: "matched" | "unavailable" | "resolved";
    officialEvidence: string;
    resolutionEvidence?: string;
    difficultyScores: [DifficultyScore, DifficultyScore, DifficultyScore, DifficultyScore, DifficultyScore];
    difficultyEvidence: string;
    difficultyException?: string;
  };
  support?: Support;
  assets: Asset[];
}

const failureCodes = ["invalid_package", "invalid_asset", "import_conflict", "database_error", "unsafe_path"] as const;
export type IngestionErrorCode = typeof failureCodes[number];

export class IngestionError extends Error {
  readonly code: IngestionErrorCode;

  constructor(code: IngestionErrorCode = "invalid_package") {
    super(code);
    this.code = code;
  }
}

export type ImportReceiptV1 = { version: 1; batchId: string; itemId: string } & (
  | { result: "metadata_only" | "validated"; ingestKey: string }
  | { result: "inserted" | "reused"; ingestKey: string; questionId: string; versionId: string }
  | { result: "failed"; ingestKey?: string; error: IngestionErrorCode }
);

const batchName = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const windowsDevice = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const digest = /^[a-f0-9]{64}$/;
const stableKey = /^ingest-v1:[a-f0-9]{64}$/;
const topicIds = new Set(vocabulary.flatMap(({ subtopics }) => subtopics.map(({ id }) => id)));
const evidenceFields = "evidence reviewer reviewedAt";
export const sha256 = (data: string) => createHash("sha256").update(data, "utf8").digest("hex");

export function requireValue(condition: unknown): asserts condition {
  if (!condition) throw new IngestionError();
}

export function isBatchName(value: unknown): value is string {
  return typeof value === "string" && batchName.test(value) && !windowsDevice.test(value);
}

export function record(value: unknown): Record<string, unknown> {
  requireValue(value !== null && typeof value === "object");
  const prototype: unknown = Object.getPrototypeOf(value);
  requireValue(prototype === Object.prototype || prototype === null);
  for (const field of Object.values(Object.getOwnPropertyDescriptors(value))) {
    requireValue(field.enumerable && Object.hasOwn(field, "value"));
  }
  return value as Record<string, unknown>;
}

export function fields(value: Record<string, unknown>, required: string, optional = "") {
  const keys = required.split(" ");
  const allowed = new Set([...keys, ...optional.split(" ").filter(Boolean)]);
  requireValue(keys.every((key) => Object.hasOwn(value, key)));
  for (const key of Reflect.ownKeys(value)) {
    requireValue(typeof key === "string" && allowed.has(key) && value[key] !== undefined);
  }
}

export function array(value: unknown): unknown[] {
  requireValue(Array.isArray(value) && Reflect.ownKeys(value).length === value.length + 1);
  return Array.from({ length: value.length }, (_, index) => {
    const element = Object.getOwnPropertyDescriptor(value, index);
    requireValue(element?.enumerable && Object.hasOwn(element, "value"));
    return element.value as unknown;
  });
}

export function text(value: unknown, allowEmpty = false): value is string {
  return typeof value === "string" && value.isWellFormed() && !value.includes("\0") && (allowEmpty || !!value.trim());
}

export function identifier(value: unknown): value is string {
  return text(value) && value === value.trim() && Buffer.byteLength(value, "utf8") <= 256 &&
    !/\p{Cc}/u.test(value);
}

export function matches(value: unknown, pattern: RegExp): value is string {
  return typeof value === "string" && pattern.test(value);
}

export function integer(value: unknown, min: number, max = 2147483647): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

function dateTime(value: unknown): value is string {
  if (!matches(value, /^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value.replace(/(\d{2}:\d{2}:\d{2})Z$/, "$1.000Z");
}

function publicUrl(value: unknown) {
  if (!text(value) || /[\s\\]/u.test(value)) return false;
  const url = URL.parse(value);
  return url && (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password && !url.search;
}

export function evidence(value: Record<string, unknown>) {
  requireValue(identifier(value.evidence) && identifier(value.reviewer) && dateTime(value.reviewedAt));
}

function publicationEvidence(value: Record<string, unknown>) {
  evidence(value);
  requireValue(value.publicationAllowed === true);
}

function checkMathReview(value: unknown) {
  const entry = record(value);
  if (!Object.hasOwn(entry, "methods")) {
    fields(entry, evidenceFields);
    evidence(entry);
    return;
  }
  const methods = array(entry.methods);
  requireValue(methods.length > 0 && new Set(methods).size === methods.length &&
    methods.every((method) => mathReviewMethods.some((allowed) => allowed === method)));
  if (methods.includes("human")) {
    fields(entry, `${evidenceFields} methods`);
    evidence(entry);
  } else {
    fields(entry, "evidence methods");
    requireValue(identifier(entry.evidence));
  }
}

export function parseOccurrence(value: unknown): OccurrenceV1 {
  const occurrence = record(value);
  fields(occurrence, "version documentId edition reference retention", "documentSha256 pages");
  requireValue(occurrence.version === 1 && identifier(occurrence.documentId) && identifier(occurrence.edition) &&
    identifier(occurrence.reference));
  if (Object.hasOwn(occurrence, "documentSha256")) requireValue(matches(occurrence.documentSha256, digest));
  if (Object.hasOwn(occurrence, "pages")) {
    let previous = 0;
    const pages = array(occurrence.pages);
    requireValue(pages.length > 0);
    for (const page of pages) {
      requireValue(integer(page, previous + 1));
      previous = page;
    }
  }
  const retention = record(occurrence.retention);
  if (retention.kind === "metadata_only") {
    fields(retention, "kind reason reviewer");
    requireValue(identifier(retention.reason) && identifier(retention.reviewer));
  } else {
    fields(retention, `kind basis ${evidenceFields}`);
    requireValue(retention.kind === "full" && (retention.basis === "authorized" || retention.basis === "public_domain"));
    evidence(retention);
  }
  return occurrence as unknown as OccurrenceV1;
}

export function fullOccurrence(value: unknown): FullOccurrence {
  const occurrence = parseOccurrence(value);
  requireValue(occurrence.retention.kind === "full");
  return { ...occurrence, retention: occurrence.retention };
}

export function ingestKey({ documentId, edition, reference }: OccurrenceV1): string {
  return `ingest-v1:${sha256(`${documentId}\n${edition}\n${reference}`)}`;
}

function inlineMath(value: unknown, allowEmpty: boolean) {
  requireValue(text(value, allowEmpty));
  let open = false;
  let count = 0;
  for (const [delimiter] of value.matchAll(/\\[\\()]/g)) {
    if (delimiter === "\\\\") continue;
    requireValue(delimiter === "\\(" ? !open : open);
    open = !open;
    if (!open) count++;
  }
  const formulas = splitMathText(value).filter(({ kind }) => kind === "math");
  requireValue(!open && formulas.length === count && formulas.every(({ value }) => renderMath(value, false) !== null));
}

export function blocks(value: unknown): Block[] {
  const items = array(value);
  requireValue(items.length > 0);
  for (const item of items) {
    const block = record(item);
    switch (block.kind) {
      case "text":
        fields(block, "kind text");
        inlineMath(block.text, false);
        break;
      case "math":
        fields(block, "kind latex");
        requireValue(text(block.latex) && renderMath(block.latex, true) !== null);
        break;
      case "table": {
        fields(block, "kind headers rows");
        const headers = array(block.headers);
        const rows = array(block.rows).map(array);
        requireValue(hasTableShape(headers, rows));
        for (const cell of [...headers, ...rows.flat()]) inlineMath(cell, true);
        break;
      }
      case "image":
        fields(block, "kind assetId alt", "caption");
        requireValue(matches(block.assetId, uuid) && text(block.alt));
        if (Object.hasOwn(block, "caption")) requireValue(text(block.caption));
        break;
      default:
        throw new IngestionError();
    }
  }
  return items as Block[];
}

function alternatives(value: unknown): Alternative[] {
  const items = array(value);
  requireValue(items.length >= 2 && items.length <= 5);
  const ids = new Set<string>();
  for (const item of items) {
    const alternative = record(item);
    fields(alternative, "id content");
    const parsed = parseGradeItemInput("00000000-0000-0000-0000-000000000000", alternative.id);
    requireValue(parsed.status === "ok" && !ids.has(parsed.value.alternativeId));
    ids.add(parsed.value.alternativeId);
    blocks(alternative.content);
  }
  return items as Alternative[];
}

export function parseExtractedItem(value: unknown): ExtractedItemV1 {
  const item = record(value);
  fields(item, "version occurrence statement alternatives fragments", "support");
  requireValue(item.version === 1);
  const occurrence = fullOccurrence(item.occurrence);
  blocks(item.statement);
  alternatives(item.alternatives);
  if (Object.hasOwn(item, "support")) blocks(item.support);
  const fragments = array(item.fragments);
  requireValue(fragments.length > 0);
  for (const entry of fragments) {
    const fragment = record(entry);
    fields(fragment, "page bounds method tool");
    requireValue(integer(fragment.page, 1) && (!occurrence.pages || occurrence.pages.includes(fragment.page)) &&
      (fragment.method === "text" || fragment.method === "ocr" || fragment.method === "manual") && identifier(fragment.tool));
    const bounds = array(fragment.bounds);
    requireValue(bounds.length === 4 && bounds.every((bound): bound is number =>
      typeof bound === "number" && Number.isFinite(bound) && bound >= 0) && bounds[2] > bounds[0] && bounds[3] > bounds[1]);
  }
  return item as unknown as ExtractedItemV1;
}

function source(value: unknown) {
  const entry = record(value);
  const required = `kind publicationAllowed ${evidenceFields}`;
  if (entry.kind === "authorial") {
    fields(entry, `${required} author`, "sourceName");
  } else {
    const external = "author sourceName institution examName examYear phase officialUrl";
    requireValue(entry.kind === "external_original" || entry.kind === "external_adapted");
    fields(entry, `${required} originalReference${entry.kind === "external_adapted" ? " adaptation" : ""}`, external);
    requireValue(text(entry.originalReference) && (text(entry.author) || text(entry.institution)));
    if (Object.hasOwn(entry, "examYear")) requireValue(integer(entry.examYear, 1, 9999));
    if (Object.hasOwn(entry, "officialUrl")) requireValue(publicUrl(entry.officialUrl));
  }
  for (const key of ["author", "sourceName", "institution", "examName", "phase"]) {
    if (Object.hasOwn(entry, key)) requireValue(text(entry[key]));
  }
  if (entry.kind === "external_adapted") {
    const adaptation = record(entry.adaptation);
    fields(adaptation, "changes evidence");
    requireValue(text(adaptation.changes) && identifier(adaptation.evidence));
  }
  publicationEvidence(entry);
}

function review(value: unknown, ids: Set<string>, correctId: string, difficulty: unknown) {
  const entry = record(value);
  fields(entry, "duplicateEvidence previewEvidence independentAlternativeId independentEvidence officialOutcome officialEvidence difficultyScores difficultyEvidence",
    "difficultyException resolutionEvidence");
  for (const field of ["duplicateEvidence", "previewEvidence", "independentEvidence", "officialEvidence", "difficultyEvidence"]) {
    requireValue(identifier(entry[field]));
  }
  requireValue(typeof entry.independentAlternativeId === "string" && ids.has(entry.independentAlternativeId));
  const resolutionNeeded = entry.independentAlternativeId !== correctId || entry.officialOutcome === "resolved";
  requireValue(entry.officialOutcome === "resolved" || entry.officialOutcome === "matched" || entry.officialOutcome === "unavailable");
  requireValue(resolutionNeeded ? identifier(entry.resolutionEvidence) : !Object.hasOwn(entry, "resolutionEvidence"));
  const { difficulty: calculated } = scoreDifficulty(entry.difficultyScores);
  requireValue(calculated === difficulty ? !Object.hasOwn(entry, "difficultyException") : identifier(entry.difficultyException));
}

export function scoreDifficulty(value: unknown) {
  const scores = array(value);
  const weights = [20, 25, 30, 15, 10];
  requireValue(scores.length === weights.length && scores.every((score): score is DifficultyScore => integer(score, 0, 3)));
  const weighted = scores.reduce<number>((sum, score, index) => sum + score * weights[index], 0);
  const difficulty: QuestionDifficulty = weighted < 120 ? "easy" : weighted < 210 ? "medium" : "hard";
  return { scores, weighted, difficulty };
}

export function checkTaxonomy(primary: unknown, secondary: unknown) {
  const secondaries = array(secondary);
  requireValue(typeof primary === "string" && topicIds.has(primary) &&
    secondaries.length <= 3 && new Set(secondaries).size === secondaries.length && secondaries.every((id) =>
      typeof id === "string" && topicIds.has(id) && id !== primary));
}

function resource(value: Record<string, unknown>) {
  publicationEvidence(value);
  requireValue(matches(value.id, uuid) && text(value.sourceLabel));
  if (Object.hasOwn(value, "sourceUrl")) requireValue(publicUrl(value.sourceUrl));
}

type AssetFile = Pick<Asset, "id" | "objectKey" | "mimeType" | "width" | "height" | "sha256">;

export function assetFile(entry: Record<string, unknown>): AssetFile {
  requireValue(matches(entry.id, uuid) && integer(entry.width, 1) && integer(entry.height, 1) && matches(entry.sha256, digest));
  const extension = entry.mimeType === "image/png" ? "png" : entry.mimeType === "image/jpeg" ? "jpg" :
    entry.mimeType === "image/webp" ? "webp" : null;
  requireValue(extension && entry.objectKey === `assets/${entry.id}.${extension}`);
  return entry as AssetFile;
}

function checkResources(value: Record<string, unknown>, presentation: Block[][], solution: Block[]) {
  const available = new Map<string, string>();
  for (const asset of array(value.assets)) {
    const entry = record(asset);
    fields(entry, `id visibility objectKey mimeType width height sha256 sourceLabel publicationAllowed ${evidenceFields}`, "sourceUrl");
    resource(entry);
    const { id } = assetFile(entry);
    requireValue(!available.has(id) && (entry.visibility === "presentation" || entry.visibility === "solution_only"));
    available.set(id, entry.visibility);
  }
  if (Object.hasOwn(value, "support")) {
    const support = record(value.support);
    fields(support, `id content sourceLabel publicationAllowed ${evidenceFields}`, "sourceUrl");
    resource(support);
    presentation.push(blocks(support.content));
  }
  const used = new Set<string>();
  for (const block of [...presentation.flat(), ...solution]) {
    if (block.kind !== "image") continue;
    requireValue(available.has(block.assetId));
    used.add(block.assetId);
  }
  requireValue(available.size === used.size && presentation.flat().every((block) =>
    block.kind !== "image" || available.get(block.assetId) === "presentation"));
}

export function parseReviewedItem(value: unknown): ReviewedItemV1 {
  const item = record(value);
  fields(item, "version occurrence difficulty primarySubtopicId secondarySubtopicIds statement alternatives correctAlternativeId solution source mathReview review assets", "support");
  requireValue(item.version === 1 && (item.difficulty === "easy" || item.difficulty === "medium" || item.difficulty === "hard"));
  fullOccurrence(item.occurrence);
  checkTaxonomy(item.primarySubtopicId, item.secondarySubtopicIds);
  const statement = blocks(item.statement);
  const options = alternatives(item.alternatives);
  const ids = new Set(options.map(({ id }) => id));
  requireValue(typeof item.correctAlternativeId === "string" && ids.has(item.correctAlternativeId));
  source(item.source);
  checkMathReview(item.mathReview);
  review(item.review, ids, item.correctAlternativeId, item.difficulty);
  checkResources(item, [statement, ...options.map(({ content }) => content)], blocks(item.solution));
  return item as unknown as ReviewedItemV1;
}

export function parseImportReceipt(value: unknown): ImportReceiptV1 {
  const receipt = record(value);
  const required = "version batchId itemId result";
  requireValue(receipt.version === 1 && isBatchName(receipt.batchId) && isBatchName(receipt.itemId));
  switch (receipt.result) {
    case "metadata_only":
    case "validated":
      fields(receipt, `${required} ingestKey`);
      requireValue(matches(receipt.ingestKey, stableKey));
      break;
    case "inserted":
    case "reused":
      fields(receipt, `${required} ingestKey questionId versionId`);
      requireValue(matches(receipt.ingestKey, stableKey) && receipt.questionId === receipt.ingestKey && matches(receipt.versionId, uuid));
      break;
    case "failed":
      fields(receipt, `${required} error`, "ingestKey");
      requireValue(failureCodes.some((code) => code === receipt.error));
      if (Object.hasOwn(receipt, "ingestKey")) requireValue(matches(receipt.ingestKey, stableKey));
      break;
    default:
      throw new IngestionError();
  }
  return receipt as unknown as ImportReceiptV1;
}

function canonicalJson(value: ReviewedItemV1) {
  return JSON.stringify(value, (_key, part: unknown) => {
    if (part === null || typeof part !== "object" || Array.isArray(part)) return part;
    const fields = part as Record<string, unknown>;
    return Object.fromEntries(Object.keys(fields).sort().map((key) => [key, fields[key]]));
  });
}

export function toImportPayload(item: ReviewedItemV1) {
  const { occurrence, source, mathReview, support, assets, ...base } = item;
  const omit = <T extends object, K extends keyof T>(value: T, ...keys: K[]): Omit<T, K> => {
    const projection: Partial<T> = { ...value };
    for (const key of keys) delete projection[key];
    return projection as Omit<T, K>;
  };
  return {
    ...omit(base, "review"), ...omit(occurrence, "retention"),
    source: { ...omit(source, "adaptation", "publicationAllowed"), kind: source.kind === "authorial" ? "authorial" : "external" },
    mathReview: { ...mathReview, evidence: JSON.stringify({
      reference: mathReview.evidence, packageSha256: sha256(canonicalJson(item)),
    }) },
    ...(support ? { support: omit(support, "publicationAllowed") } : {}),
    assets: assets.map((asset) => omit(asset, "publicationAllowed")),
  };
}
