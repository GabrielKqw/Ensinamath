import type { ConfirmedAnswer } from "./confirm-answer";

type FailureReason = "connection" | "validation";

type QuestionResponse = { alternativeId: string } & (
  | { status: "selected" | "submitting" }
  | { status: "failed"; reason: FailureReason }
  | { status: "graded"; result: ConfirmedAnswer }
);

export type QuestionResponses = ReadonlyMap<string, QuestionResponse>;

type ResponseEvent =
  | { type: "select"; alternativeId: string }
  | { type: "submit" }
  | { type: "failed"; reason: FailureReason }
  | { type: "graded"; result: ConfirmedAnswer };

export function updateQuestionResponse(
  responses: QuestionResponses,
  questionId: string,
  event: ResponseEvent,
): QuestionResponses {
  const current = responses.get(questionId);
  let next: QuestionResponse;

  switch (event.type) {
    case "select":
      if (current?.status === "submitting" || current?.status === "graded") return responses;
      next = { status: "selected", alternativeId: event.alternativeId };
      break;
    case "submit":
      if (current?.status !== "selected" && current?.status !== "failed") return responses;
      next = { status: "submitting", alternativeId: current.alternativeId };
      break;
    case "failed":
      if (current?.status !== "submitting") return responses;
      next = { status: "failed", alternativeId: current.alternativeId, reason: event.reason };
      break;
    case "graded":
      if (current?.status !== "submitting") return responses;
      next = { status: "graded", alternativeId: current.alternativeId, result: event.result };
      break;
  }

  return new Map(responses).set(questionId, next);
}

export function getAlternativeLabel(index: number): string {
  let label = "";
  for (let position = index; position >= 0; position = Math.floor(position / 26) - 1) {
    label = String.fromCharCode(65 + (position % 26)) + label;
  }
  return label;
}
