import type { MathBlock, QuestionDifficulty, TableBlock, TextBlock } from "./question.ts";

export interface DailyChallengeImageReference {
  kind: "image";
  assetId: string;
  alt: string;
  caption?: string;
  resource: {
    mimeType: string;
    width: number;
    height: number;
    sourceLabel: string;
    sourceUrl?: string;
  };
}

export type DailyChallengeBlock = TextBlock | MathBlock | TableBlock | DailyChallengeImageReference;

export type DailyChallengeAttribution = { author?: string; sourceName?: string } & (
  | { kind: "authorial" }
  | {
    kind: "external";
    institution?: string;
    examName?: string;
    examYear?: number;
    phase?: string;
    originalReference?: string;
    officialUrl?: string;
  }
);

export interface DailyChallengeItem {
  itemId: string;
  difficulty: QuestionDifficulty;
  subjectId?: string;
  subject: string;
  subtopic: string;
  statement: readonly DailyChallengeBlock[];
  attribution: DailyChallengeAttribution;
  alternatives: readonly { id: string; content: readonly DailyChallengeBlock[] }[];
  support: {
    id: string;
    content: readonly DailyChallengeBlock[];
    sourceLabel: string;
    sourceUrl: string | null;
  } | null;
}

export interface DailyChallengePresentation {
  challengeId: string;
  date: string;
  items: readonly DailyChallengeItem[];
}

export interface DailyItemGrade {
  correct: boolean;
  correctAlternativeId: string;
  solution: readonly DailyChallengeBlock[];
}

type DailyChallengeFailure = "unavailable" | "invalid_input" | "invalid_payload" | "database_error";

export type DailyChallengeResult<T, Failure extends DailyChallengeFailure> =
  | { status: "ok"; value: T }
  | { [Status in Failure]: { status: Status } }[Failure];
