import { SectionBand } from "@/components/shell/section-band";
import type { DailyChallengeItem } from "../challenge-models";
import { ChallengeQuestion } from "./challenge-question";
import { DailyChallengeWorkspace } from "./daily-challenge-workspace";
import { DifficultyNavigation } from "./difficulty-navigation";
import { QuestionConfirmation } from "./question-confirmation";
import { DailyProgress, CurrentQuestionTimer } from "./daily-progress";

const officialDateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "UTC" });

export function DailyChallengeStatus({ children }: { children: string }) {
  return (
    <>
      <SectionBand title="Desafio diário" />
      <div className="mx-auto mt-6 max-w-176 rounded-lg border bg-panel px-5 py-6 sm:mt-8 sm:px-8">
        <p role="status" className="text-base leading-7 text-muted-foreground">{children}</p>
      </div>
    </>
  );
}

export function DailyChallenge({ date, question }: { date: string; question: DailyChallengeItem }) {
  return (
    <>
      <SectionBand title="Desafio diário">
        <time dateTime={date}>{officialDateFormat.format(new Date(date))}</time>
        <DailyProgress summary />
      </SectionBand>
      <DailyChallengeWorkspace
        questionId={question.itemId}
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
    </>
  );
}
