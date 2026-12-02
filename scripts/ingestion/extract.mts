import { createHash } from "node:crypto";
import { readPackage } from "./batch.mts";
import { runWorker } from "./pdf-container.mts";
import {
  array, evidence, fields, fullOccurrence, identifier, integer, isBatchName, matches, parseExtractedItem,
  parseOccurrence, record, requireValue, text, type Alternative, type Block, type ExtractedItemV1,
} from "./contracts.mts";

export const digest = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
export const digestPattern = /^[a-f0-9]{64}$/;
export const maxPdf = 16 * 1024 * 1024;
const pagesPerWorker = 100;
const maxPages = 400;
const tool = "pdfplumber-0.11.11";
type Bounds = [number, number, number, number];
type Region = { kind: "questions" | "answers"; bounds: Bounds };
export type Warning = "missing_question" | "repeated_question" | "out_of_scope" | "page_error" |
  "column_boundary" | "figure_review" | "table_review" | "math_review" | "answer_boundary" |
  "alternative_order" | "incomplete" | "invalid_content" | "unassigned_fragment" | "solution_review";
type Glyph = { text: string; bounds: Bounds };
type Event = { bounds: Bounds } & (
  | { kind: "text"; text: string; uncertain: boolean; glyphs?: Glyph[] }
  | { kind: "table"; cells: (string | null)[][] }
  | { kind: "figure" }
);
type Page = { page: number; error: "page_error" } | {
  page: number;
  clipped?: boolean;
  regions: { kind: Region["kind"]; index: number; events: Event[] }[];
};
export type Located = { page: number; region: number; event: Event };
interface Profile {
  regions: Region[];
  pages: Record<string, Region[]>;
  questionPrefix: string;
  expectedAlternatives: number;
  answerHeading: string;
  supportHeading?: string;
  solutionHeading?: string;
  firstRowHeaders: boolean;
}

function bounds(value: unknown, max: number, glyph = false): Bounds {
  const box = array(value);
  requireValue(box.length === 4 && box.every((n): n is number =>
    typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= max) &&
    (glyph ? box[2] >= box[0] && box[3] >= box[1] : box[2] > box[0] && box[3] > box[1]));
  return box as Bounds;
}

function regions(value: unknown): Region[] {
  const entries = array(value);
  requireValue(entries.length <= 8);
  const ordered: Region[] = [];
  for (const value of entries) {
    const entry = record(value);
    fields(entry, "kind bounds");
    requireValue(entry.kind === "questions" || entry.kind === "answers");
    const box = bounds(entry.bounds, 1);
    requireValue(ordered.every(({ bounds: prior }) =>
      box[2] <= prior[0] || box[0] >= prior[2] || box[3] <= prior[1] || box[1] >= prior[3]));
    ordered.push({ kind: entry.kind, bounds: box });
  }
  return ordered;
}

function parseProfile(value: unknown): Profile {
  const profile = record(value);
  fields(profile, "regions questionPrefix expectedAlternatives answerHeading firstRowHeaders", "pages supportHeading solutionHeading");
  requireValue(text(profile.questionPrefix, true) && profile.questionPrefix.length <= 40 &&
    profile.questionPrefix === profile.questionPrefix.trim() && integer(profile.expectedAlternatives, 2, 5) &&
    identifier(profile.answerHeading) && typeof profile.firstRowHeaders === "boolean");
  for (const key of ["supportHeading", "solutionHeading"] as const) {
    if (Object.hasOwn(profile, key)) requireValue(identifier(profile[key]));
  }
  const headings = [profile.answerHeading, profile.supportHeading, profile.solutionHeading].filter((value) => typeof value === "string");
  requireValue(new Set(headings.map((heading) => heading.toLowerCase())).size === headings.length);
  const pages: Profile["pages"] = {};
  for (const [page, value] of Object.entries(profile.pages === undefined ? {} : record(profile.pages))) {
    requireValue(/^[1-9]\d{0,2}$/.test(page) && Number(page) <= maxPages);
    pages[page] = regions(value);
  }
  return { ...profile, pages, regions: regions(profile.regions) } as Profile;
}

export function parseExtractionSource(value: unknown) {
  const job = record(value);
  fields(job, "version items", "pdf");
  requireValue(job.version === 1);
  const items = array(job.items).map((value) => {
    const item = record(value);
    fields(item, "itemId occurrence", "number attribution");
    requireValue(isBatchName(item.itemId));
    const occurrence = parseOccurrence(item.occurrence);
    if (occurrence.retention.kind === "metadata_only") {
      fields(item, "itemId occurrence");
      return { itemId: item.itemId, occurrence, number: null, attribution: null };
    }
    requireValue(integer(item.number, 1, 9999) && identifier(item.attribution) && occurrence.pages?.length &&
      occurrence.pages.every((page, index, pages) => page <= maxPages && (!index || page === pages[index - 1] + 1)));
    return { itemId: item.itemId, occurrence, number: item.number, attribution: item.attribution };
  });
  requireValue(items.length > 0 && items.length <= 300 && new Set(items.map(({ itemId }) => itemId)).size === items.length);
  if (job.pdf === undefined) {
    requireValue(items.every(({ number }) => number === null));
    return { items, pdf: null };
  }
  const pdf = record(job.pdf);
  fields(pdf, "sha256 extraction storage profile", "officialKey sourceSolution");
  requireValue(matches(pdf.sha256, digestPattern) && items.every(({ number, occurrence }) =>
    number !== null && occurrence.documentId === items[0].occurrence.documentId &&
    occurrence.edition === items[0].occurrence.edition && occurrence.documentSha256 === pdf.sha256) &&
    new Set(items.map(({ number }) => number)).size === items.length &&
    new Set(items.map(({ occurrence }) => occurrence.reference)).size === items.length);
  for (const value of [pdf.extraction, pdf.storage, pdf.officialKey, pdf.sourceSolution]) {
    if (value === undefined) continue;
    const grant = record(value);
    fields(grant, "evidence reviewer reviewedAt");
    evidence(grant);
  }
  return { items, pdf: { sha256: pdf.sha256, profile: parseProfile(pdf.profile),
    readKeys: pdf.officialKey !== undefined, retainSourceSolution: pdf.sourceSolution !== undefined } };
}

function parseEvent(value: unknown): Event {
  const event = record(value);
  const box = bounds(event.bounds, 20000);
  if (event.kind === "text") {
    fields(event, "kind bounds text uncertain", "glyphs");
    requireValue(text(event.text) && typeof event.uncertain === "boolean");
    const glyphs = event.glyphs === undefined ? undefined : array(event.glyphs).map((value) => {
      const glyph = record(value);
      fields(glyph, "text bounds");
      requireValue(text(glyph.text, true));
      return { text: glyph.text, bounds: bounds(glyph.bounds, 20000, true) };
    });
    return { kind: "text", bounds: box, text: event.text, uncertain: event.uncertain, ...(glyphs ? { glyphs } : {}) };
  }
  if (event.kind === "table") {
    fields(event, "kind bounds cells");
    const cells = array(event.cells).map((row) => array(row).map((cell) => {
      requireValue(cell === null || text(cell, true));
      return cell;
    }));
    return { kind: "table", bounds: box, cells };
  }
  fields(event, "kind bounds");
  requireValue(event.kind === "figure");
  return { kind: "figure", bounds: box };
}

function parsePages(value: unknown, first: number, last: number): Page[] {
  const pages = array(value);
  requireValue(pages.length <= last - first + 1);
  return pages.map((value, index): Page => {
    const page = record(value);
    requireValue(page.page === first + index);
    if (page.error === "page_error") {
      fields(page, "page error");
      return { page: page.page, error: page.error };
    }
    try {
      fields(page, "page regions", "clipped");
      requireValue(page.clipped === undefined || page.clipped === true);
      return { page: page.page, clipped: page.clipped, regions: array(page.regions).map((value, index) => {
        const region = record(value);
        fields(region, "index kind events");
        requireValue(region.index === index && (region.kind === "questions" || region.kind === "answers"));
        return { index, kind: region.kind, events: array(region.events).map(parseEvent) };
      }) };
    } catch {
      return { page: page.page, error: "page_error" };
    }
  });
}

export async function readPdf(bytes: Buffer, profile: Profile, readKeys: boolean) {
  if (bytes.length > maxPdf) throw new Error("pdf_limit");
  const read = async (range: { first: number; last: number } | { count: true }) => {
    const header = JSON.stringify({ ...profile, readKeys, ...range }) + "\n";
    if (Buffer.byteLength(header) > 65536) throw new Error("pdf_limit");
    return readPackage(await runWorker(Buffer.concat([Buffer.from(header), bytes]), false));
  };
  const count = await read({ count: true });
  if (!integer(count, 1, maxPages)) throw new Error("pdf_limit");
  const pages: Page[] = [];
  for (let first = 1; first <= count; first += pagesPerWorker) {
    const last = Math.min(count, first + pagesPerWorker - 1);
    try {
      const interval = parsePages(await read({ first, last }), first, last);
      requireValue(interval.length === last - first + 1);
      pages.push(...interval);
    } catch (error) {
      if (!(error instanceof Error) || !["pdf_limit", "pdf_worker_failed", "invalid_package"].includes(error.message)) throw error;
      for (let page = first; page <= last; page++) pages.push({ page, error: "page_error" });
    }
  }
  return pages;
}

export async function checkExtractor() {
  const check = record(readPackage(await runWorker(Buffer.alloc(0), true)));
  fields(check, "fileReadDenied fileWriteDenied networkDenied processDenied memoryDenied kernelLimits");
  requireValue(Object.values(check).every((value) => value === true));
}

type Item = ReturnType<typeof parseExtractionSource>["items"][number];
type Lane = "statement" | "support" | "solution" | Alternative["id"];
type Segment = {
  number: number;
  fragments: Located[];
  content: Map<Lane, Block[]>;
  alternatives: string[];
  warnings: Set<Warning>;
};
const option = /^(?:\(([A-E])\)|([A-E])[.)])\s*(.*)$/i;
const escapePattern = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function lineBlock(raw: string): Block | undefined {
  const value = raw.trim();
  if (!value) return;
  const display = /^\\\[([\s\S]+)\\\]$/.exec(value);
  return display ? { kind: "math", latex: display[1] } : { kind: "text", text: value };
}

export function segmentPdf(pages: Page[], profile: Profile, retainSourceSolution = false) {
  const prefix = escapePattern(profile.questionPrefix);
  const question = new RegExp(prefix ? "^" + prefix + "\\s*(\\d{1,4})(?:\\s*[.):-]\\s*|\\s+|$)(.*)$" :
    "^(\\d{1,4})[.)](?:\\s+|$)(.*)$", "i");
  const keyLine = /^(?:\w+\s+)?(\d{1,4})\s*[-.):]?\s*([A-E])(?:[.)])?$/i;
  const segments = new Map<number, Segment[]>();
  const official = new Map<number, Set<string>>();
  const damaged = new Set<number>();
  const unassigned = new Set<number>();
  let active: Segment | undefined;
  let lane: Lane = "statement";
  let answerBoundary = false;
  for (const page of pages) {
    if ("error" in page) {
      damaged.add(page.page);
      active?.warnings.add("page_error");
      active = undefined;
      continue;
    }
    for (const region of page.regions) {
      for (const event of region.events) {
        const value = event.kind === "text" ? event.text.trim() : "";
        if (region.kind === "answers") {
          const match = keyLine.exec(value);
          if (match) {
            const number = Number(match[1]);
            const keys = official.get(number) ?? new Set<string>();
            keys.add(match[2].toLowerCase());
            official.set(number, keys);
          }
          continue;
        }
        const heading = value.replace(/:$/, "").trim().toLowerCase();
        if (heading === profile.answerHeading.toLowerCase()) {
          active?.warnings.add("answer_boundary");
          answerBoundary = true;
          active = undefined;
        }
        if (answerBoundary) continue;
        const start = question.exec(value);
        const located = { page: page.page, region: region.index, event };
        let block: Block | undefined;
        if (start) {
          const number = Number(start[1]);
          active = { number, fragments: [], content: new Map(), alternatives: [], warnings: new Set() };
          const occurrences = segments.get(number) ?? [];
          occurrences.push(active);
          segments.set(number, occurrences);
          lane = "statement";
          block = lineBlock(start[2]);
        } else if (!active) {
          unassigned.add(page.page);
          continue;
        } else if (heading === profile.supportHeading?.toLowerCase()) {
          lane = "support";
        } else if (heading === profile.solutionHeading?.toLowerCase()) {
          lane = "solution";
          active.warnings.add("solution_review");
          if (!retainSourceSolution) continue;
        } else if (lane === "solution" && !retainSourceSolution) {
          continue;
        } else if (lane !== "solution" && active.alternatives.length >= profile.expectedAlternatives && keyLine.test(value)) {
          active.warnings.add("answer_boundary");
          continue;
        } else if (event.kind === "table") {
          active.warnings.add("table_review");
          const [headers, ...rows] = event.cells;
          if (profile.firstRowHeaders && headers?.length && rows.length &&
              headers.every((cell) => cell !== null) && rows.every((row) =>
                row.length === headers.length && row.every((cell) => cell !== null))) {
            block = { kind: "table", headers, rows: rows as string[][] };
          }
        } else if (event.kind === "figure") {
          active.warnings.add("figure_review");
        } else {
          const match = lane === "solution" ? null : option.exec(value);
          if (match) {
            lane = (match[1] || match[2]).toLowerCase();
            active.alternatives.push(lane);
            block = lineBlock(match[3]);
          } else {
            block = lineBlock(value);
          }
        }
        if (event.kind === "text" && (event.uncertain || /[\uFFFD⁰-₟⅐-↉√−±×÷≤≥≠]|(?:\(cid:\d+\))/.test(value))) {
          active.warnings.add("math_review");
        }
        if (page.clipped) active.warnings.add("column_boundary");
        active.fragments.push(located);
        if (block) {
          const content = active.content.get(lane);
          if (content) content.push(block);
          else active.content.set(lane, [block]);
        }
      }
    }
  }
  return { segments, official, damaged, unassigned, pageCount: pages.length };
}

export function normalizeItem(item: Item, segmented: ReturnType<typeof segmentPdf>, profile: Profile) {
  const occurrence = fullOccurrence(item.occurrence);
  const scope = occurrence.pages ?? [];
  const matches = segmented.segments.get(item.number ?? -1) ?? [];
  const warnings = new Set<Warning>();
  if (scope.some((page) => segmented.damaged.has(page) || page > segmented.pageCount)) warnings.add("page_error");
  if (scope.some((page) => segmented.unassigned.has(page))) warnings.add("unassigned_fragment");
  if (matches.length === 0) warnings.add("missing_question");
  if (matches.length > 1) warnings.add("repeated_question");
  const segment = matches.length === 1 ? matches[0] : undefined;
  if (segment && segment.fragments.some(({ page }) => !scope.includes(page))) warnings.add("out_of_scope");
  if (!segment || warnings.has("out_of_scope")) return { warnings: [...warnings], fragments: [] };
  for (const warning of segment.warnings) warnings.add(warning);
  const expected = "abcde".slice(0, profile.expectedAlternatives);
  const ids = segment.alternatives.join("");
  if (ids !== expected) warnings.add(ids.length < expected.length ? "incomplete" : "alternative_order");
  const statement = segment.content.get("statement") ?? [];
  const support = segment.content.get("support");
  const solution = segment.content.get("solution");
  const alternatives = segment.alternatives.map((id) => ({ id, content: segment.content.get(id) ?? [] }));
  if (!statement.length || alternatives.some(({ content }) => !content.length)) warnings.add("incomplete");
  let candidate: ExtractedItemV1 | undefined;
  if (ids === expected && !warnings.has("page_error")) {
    try {
      candidate = parseExtractedItem({
        version: 1, occurrence, statement, alternatives, ...(support ? { support } : {}),
        fragments: segment.fragments.filter(({ event }) => event.kind !== "figure").map(({ page, event }) =>
          ({ page, bounds: event.bounds, method: "text", tool })),
      });
    } catch {
      warnings.add("invalid_content");
    }
  }
  return { warnings: [...warnings], fragments: segment.fragments, candidate, solution };
}

export function parseLocated(value: unknown): Located[] {
  return array(value).map((value) => {
    const entry = record(value);
    fields(entry, "page region event");
    requireValue(integer(entry.page, 1, maxPages) && integer(entry.region, 0, 7));
    return { page: entry.page, region: entry.region, event: parseEvent(entry.event) };
  });
}
