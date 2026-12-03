export type QuestionDifficulty = "easy" | "medium" | "hard";

export interface TextBlock {
  kind: "text";
  /** Delimitadores \( ... \) marcam LaTeX inline. */
  text: string;
}

export interface MathBlock {
  kind: "math";
  latex: string;
}

export interface TableBlock {
  kind: "table";
  headers: readonly string[];
  rows: readonly (readonly string[])[];
}
