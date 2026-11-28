export type QuestionDifficulty = "easy" | "medium" | "hard";

export type QuestionOrigin =
  | {
      kind: "authorial";
      author?: string;
    }
  | {
      kind: "entrance-exam";
      institution: string;
      year: number;
      phase?: string;
      originalNumber?: number;
      sourceUrl?: string;
      usagePermission?: string;
    };

export interface QuestionFigure {
  src: string;
  alt: string;
}

export interface QuestionAlternative {
  id: string;
  text: string;
}

export interface Question {
  id: string;
  difficulty: QuestionDifficulty;
  subject: string;
  subtopic: string;
  statement: string;
  figures?: readonly QuestionFigure[];
  alternatives: readonly QuestionAlternative[];
  origin: QuestionOrigin;
}

export interface QuestionAnswer {
  correctAlternativeId: QuestionAlternative["id"];
  solution: string;
}
