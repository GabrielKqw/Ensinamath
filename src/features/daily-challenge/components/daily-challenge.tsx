import type { ReactNode } from "react";
import type { DailyChallengeItem } from "../challenge-models";
import { ChallengeQuestion } from "./challenge-question";
import { DailyChallengeWorkspace } from "./daily-challenge-workspace";
import { DifficultyNavigation } from "./difficulty-navigation";
import { QuestionConfirmation } from "./question-confirmation";
import { DailyProgress, CurrentQuestionTimer } from "./daily-progress";

const officialDateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "UTC" });

function ChallengeIntro({ children }: { children: ReactNode }) {
  return (
    <header>
      <h1 className="text-[2rem] leading-tight font-semibold tracking-tight sm:text-[2.75rem]">Desafio diário</h1>
      <div className="mt-2.5 space-y-1 text-sm leading-6 text-muted-foreground">{children}</div>
    </header>
  );
}

export function DailyChallengeStatus({ children }: { children: string }) {
  return <div className="mx-auto max-w-176"><ChallengeIntro><p role="status">{children}</p></ChallengeIntro></div>;
}

export function DailyChallenge({ date, question }: { date: string; question: DailyChallengeItem }) {
  return (
    <DailyChallengeWorkspace
      questionId={question.itemId}
      intro={(
        <ChallengeIntro>
          <time dateTime={date} className="block">{officialDateFormat.format(new Date(date))}</time>
          <DailyProgress summary />
        </ChallengeIntro>
      )}
      navigation={<DifficultyNavigation active={question.difficulty} />}
      timer={<CurrentQuestionTimer key={question.itemId} questionId={question.itemId} />}
      progress={<DailyProgress />}
    >
      <ChallengeQuestion question={question} />

      <QuestionConfirmation
        questionId={question.itemId}
        alternativeIds={question.alternatives.map(({ id }) => id)}
      />
    </DailyChallengeWorkspace>
  );
}
