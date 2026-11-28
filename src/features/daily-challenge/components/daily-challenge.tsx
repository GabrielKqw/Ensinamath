import type { Question } from "../question";
import { ChallengeQuestion } from "./challenge-question";
import { DifficultyNavigation } from "./difficulty-navigation";
import { QuestionConfirmation } from "./question-confirmation";

export function DailyChallenge({ question }: { question: Question }) {
  return (
    <div>
      <header>
        <h1 className="text-4xl leading-tight font-semibold tracking-tight sm:text-5xl">
          Desafio diário
        </h1>
        <p className="mt-2 leading-7 text-muted-foreground">
          Três questões. Um novo desafio a cada dia.
        </p>
      </header>

      <DifficultyNavigation active={question.difficulty} />
      <ChallengeQuestion question={question} />

      <QuestionConfirmation
        questionId={question.id}
        alternativeIds={question.alternatives.map(({ id }) => id)}
      />
    </div>
  );
}
