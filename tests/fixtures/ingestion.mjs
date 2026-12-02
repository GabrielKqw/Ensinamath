export function occurrenceFixture(reference = "item-1") {
  return {
    version: 1,
    documentId: "questoes-proprias",
    edition: "2026",
    reference,
    retention: {
      kind: "full", basis: "authorized", evidence: "autorizacao-base",
      reviewer: "curador", reviewedAt: "2026-12-02T09:00:00.000Z",
    },
  };
}

export function reviewedFixture(reference) {
  const evidence = { evidence: "ficha-autoral", reviewer: "curador", reviewedAt: "2026-12-02T10:00:00.000Z" };
  return {
    version: 1,
    occurrence: occurrenceFixture(reference),
    difficulty: "easy",
    primarySubtopicId: "arithmetic_operations",
    secondarySubtopicIds: [],
    statement: [{ kind: "text", text: "Qual é a soma de \\(2+2\\)?" }],
    alternatives: [
      { id: "a", content: [{ kind: "math", latex: "4" }] },
      { id: "b", content: [{ kind: "math", latex: "5" }] },
    ],
    correctAlternativeId: "a",
    solution: [{ kind: "text", text: "Somando dois com dois, obtemos quatro." }],
    source: { kind: "authorial", author: "Equipe de testes", publicationAllowed: true, ...evidence },
    mathReview: evidence,
    review: {
      duplicateEvidence: "triagem-concluida", previewEvidence: "previa-conferida",
      independentAlternativeId: "a", independentEvidence: "resolucao-independente",
      officialOutcome: "unavailable", officialEvidence: "questao-autoral",
      difficultyScores: [1, 0, 0, 0, 1], difficultyEvidence: "rubrica-conferida",
    },
    assets: [],
  };
}

export function extractedFixture(reference) {
  const { occurrence, statement, alternatives } = reviewedFixture(reference);
  return {
    version: 1, occurrence, statement, alternatives,
    fragments: [{ page: 1, bounds: [2, 3, 5, 6], method: "text", tool: "fixture-v1" }],
  };
}
