export type QuestionDifficulty = "easy" | "medium" | "hard";

export type UsagePermission =
  | { status: "unverified" | "denied"; evidence?: string }
  | { status: "permitted"; evidence: string };

export type QuestionOrigin =
  | {
      kind: "authorial";
      author?: string;
    }
  | {
      kind: "entrance-exam";
      institution?: string;
      year?: number;
      phase?: string;
      originalNumber?: number;
      sourceUrl?: string;
      sourceDocument?: {
        reference: string;
        pages?: readonly number[];
      };
      usagePermission: UsagePermission;
    };

export interface TextBlock {
  kind: "text";
  /** Delimitadores \( ... \) marcam LaTeX inline. */
  text: string;
}

export interface MathBlock {
  kind: "math";
  latex: string;
}

export interface ImageBlock {
  kind: "image";
  src: string;
  alt: string;
  caption?: string;
}

export interface TableBlock {
  kind: "table";
  headers: readonly string[];
  rows: readonly (readonly string[])[];
}

export type ContentBlock = TextBlock | MathBlock | ImageBlock | TableBlock;

export interface SupportingText {
  id: string;
  content: readonly ContentBlock[];
}

export interface QuestionAlternative {
  id: string;
  content: readonly ContentBlock[];
}

export interface Question {
  id: string;
  difficulty: QuestionDifficulty;
  subject: string;
  subtopic: string;
  statement: readonly ContentBlock[];
  supportingTextId?: SupportingText["id"];
  alternatives: readonly QuestionAlternative[];
  origin: QuestionOrigin;
  possibleDuplicateIds?: readonly string[];
}

export interface QuestionAnswer {
  correctAlternativeId: QuestionAlternative["id"];
  solution: readonly ContentBlock[];
}
