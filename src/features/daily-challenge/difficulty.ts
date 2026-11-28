import type { Question, QuestionDifficulty } from "./question";

export const difficultyOptions = [
  { value: "easy", label: "Fácil" },
  { value: "medium", label: "Média" },
  { value: "hard", label: "Difícil" },
] as const satisfies readonly { value: QuestionDifficulty; label: string }[];

export function resolveDifficulty(
  parameter: string | string[] | undefined,
): QuestionDifficulty {
  return difficultyOptions.find(({ value }) => value === parameter)?.value ?? "easy";
}

export function selectQuestionByDifficulty(
  samples: readonly { question: Question }[],
  difficulty: QuestionDifficulty,
): Question | undefined {
  return samples.find(({ question }) => question.difficulty === difficulty)?.question;
}
