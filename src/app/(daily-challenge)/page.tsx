import { DailyChallenge } from "@/features/daily-challenge/components/daily-challenge";
import { resolveDifficulty, selectQuestionByDifficulty } from "@/features/daily-challenge/difficulty";
import { sampleQuestions } from "@/features/daily-challenge/sample-questions";

export default async function Home({ searchParams }: PageProps<"/">) {
  const { difficulty: parameter } = await searchParams;
  const difficulty = resolveDifficulty(parameter);
  const question = selectQuestionByDifficulty(sampleQuestions, difficulty);

  if (!question) {
    throw new Error("The daily challenge sample question is missing for " + difficulty);
  }

  return <DailyChallenge question={question} />;
}
