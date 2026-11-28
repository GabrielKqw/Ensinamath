export type QuestionSelections = ReadonlyMap<string, string>;

export function selectAlternative(
  selections: QuestionSelections,
  questionId: string,
  alternativeId: string,
): QuestionSelections {
  return new Map(selections).set(questionId, alternativeId);
}

export function getAlternativeLabel(index: number): string {
  let label = "";
  for (let position = index; position >= 0; position = Math.floor(position / 26) - 1) {
    label = String.fromCharCode(65 + (position % 26)) + label;
  }
  return label;
}
