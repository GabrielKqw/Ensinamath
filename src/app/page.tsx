import { DailyChallenge } from "@/features/daily-challenge/components/daily-challenge";
import { sampleQuestions } from "@/features/daily-challenge/sample-questions";

export default function Home() {
  const sample = sampleQuestions.find(
    ({ question }) => question.id === "rectangle-cutout",
  );

  if (!sample) {
    throw new Error("The daily challenge sample question is missing.");
  }

  return <DailyChallenge question={sample.question} />;
}
