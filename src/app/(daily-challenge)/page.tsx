import { connection } from "next/server";
import { readToday } from "@/features/daily-challenge/challenge-access";
import { DailyChallenge, DailyChallengeStatus } from "@/features/daily-challenge/components/daily-challenge";
import { DailyChallengeSession } from "@/features/daily-challenge/components/daily-challenge-session";
import { resolveDifficulty } from "@/features/daily-challenge/difficulty";

export default async function Home({ searchParams }: PageProps<"/">) {
  await connection();
  const [{ difficulty: parameter }, challenge] = await Promise.all([searchParams, readToday()]);
  if (challenge.status === "unavailable") {
    return (
      <DailyChallengeSession challengeId={null}>
        <DailyChallengeStatus>Não há um desafio disponível para hoje.</DailyChallengeStatus>
      </DailyChallengeSession>
    );
  }
  if (challenge.status !== "ok") {
    return (
      <DailyChallengeSession challengeId={undefined}>
        <DailyChallengeStatus>O desafio está temporariamente indisponível. Tente novamente em instantes.</DailyChallengeStatus>
      </DailyChallengeSession>
    );
  }

  const difficulty = resolveDifficulty(parameter);
  const { challengeId, date, items } = challenge.value;
  const question = items.find((item) => item.difficulty === difficulty)!;
  return (
    <DailyChallengeSession challengeId={challengeId}>
      <DailyChallenge date={date} question={question} />
    </DailyChallengeSession>
  );
}
