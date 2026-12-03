import { connection } from "next/server";
import { readToday } from "@/features/daily-challenge/challenge-access";
import { StudentStatistics } from "@/features/daily-challenge/components/student-statistics";
import { officialToday } from "@/features/daily-challenge/official-date";

export default async function StatisticsPage() {
  await connection();
  const challenge = await readToday();
  return <StudentStatistics date={challenge.status === "ok" ? challenge.value.date : officialToday()} />;
}

