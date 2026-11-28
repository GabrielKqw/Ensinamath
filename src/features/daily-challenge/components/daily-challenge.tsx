import type { Question } from "../question";
import { ChallengeQuestion } from "./challenge-question";
import { DifficultyNavigation } from "./difficulty-navigation";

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

      <footer className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2">
        <button
          type="button"
          disabled
          className="min-h-11 cursor-not-allowed rounded-md bg-muted px-4 text-sm font-medium text-muted-foreground"
        >
          Confirmar resposta
        </button>
        <span className="text-sm text-muted-foreground">Em breve</span>
      </footer>
    </div>
  );
}
