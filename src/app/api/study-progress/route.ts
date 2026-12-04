import { resolveContentImages } from "@/components/content/content-image";
import { authUnavailable, openAccount, privateJson, readPrivatePost } from "@/features/account/auth-server";
import { parseImport, type AccountAnswer } from "@/features/account/progress-input";
import { readReceipt } from "@/features/account/progress-receipt";
import { gradeItem } from "@/features/daily-challenge/challenge-access";
import { localObject } from "@/features/daily-challenge/local-storage";
import { officialToday } from "@/features/daily-challenge/official-date";
import type { SavedAnswer } from "@/features/daily-challenge/student-progress";
import { queryDatabase } from "@/lib/database/server";

export async function GET() {
  const account = await openAccount();
  if (!account) return privateJson({ status: "disabled" });
  try {
    const { data: { user }, error } = await account.getUser();
    if (authUnavailable(error)) return privateJson({ status: "unavailable" }, 503);
    if (!user) {
      const owner = account.owner();
      return privateJson(owner ? { status: "expired", owner } : { status: "anonymous" });
    }
    const profile = { id: user.id, email: user.email ?? "", deletionVerified: await account.deletionAllowed() };
    const answers: AccountAnswer[] = [];
    let cursor: string | undefined;
    for (;;) {
      const page = account.client.from("study_answers")
        .select("item_id,challenge_id,challenge_date,alternative_id,difficulty,subject_id,subject_label,correct,elapsed_ms,origin")
        .order("item_id").limit(500);
      const { data, error } = await (cursor ? page.gt("item_id", cursor) : page);
      if (error) return privateJson({ status: "unavailable", profile }, 503);
      for (const row of data) {
        answers.push({ itemId: row.item_id, challengeId: row.challenge_id, date: row.challenge_date,
          alternativeId: row.alternative_id, difficulty: row.difficulty, correct: row.correct,
          elapsedMs: row.elapsed_ms, origin: row.origin, ...(row.subject_id && row.subject_label
            ? { subject: { id: row.subject_id, label: row.subject_label } } : {}) });
      }
      if (data.length < 500) break;
      cursor = data.at(-1)?.item_id;
    }

    const date = officialToday();
    const today: SavedAnswer[] = [];
    let studyUnavailable = false;
    await Promise.all(answers.filter((answer) => answer.date === date).map(async (answer) => {
      const grade = await gradeItem(answer.itemId, answer.alternativeId);
      if (grade.status !== "ok") {
        studyUnavailable ||= grade.status !== "unavailable";
        return;
      }
      today.push({ ...answer, result: { ...grade.value, images: await resolveContentImages(grade.value.solution) } });
    }));
    return privateJson({ status: "synced", profile, answers, today, studyUnavailable });
  } catch {
    return privateJson({ status: "unavailable" }, 503);
  }
}

export async function POST(request: Request) {
  const account = await openAccount();
  if (!account) return privateJson({ status: "disabled" }, 503);
  const body = localObject(await readPrivatePost(request, account.config.site, 131_072));
  if (!body) return privateJson({ status: "invalid" }, 400);
  try {
    const { data: { user }, error } = await account.getUser();
    if (authUnavailable(error)) return privateJson({ status: "unavailable" }, 503);
    if (!user || user.id !== body.expected) return privateJson({ status: "session" }, 401);
    if (body.action !== "retry" && body.action !== "import") return privateJson({ status: "invalid" }, 400);
    const receipt = body.action === "retry" ? readReceipt(user.id, body.receipt) : null;
    const answers = body.action === "import" && body.confirmed === true ? parseImport(body.answers) : receipt ? [receipt] : null;
    if (!answers) return privateJson({ status: "invalid" }, 400);
    const result = await queryDatabase<{ saved: boolean }>("grading",
      "SELECT challenge_access.record_study_answers($1::uuid, $2::jsonb, $3::text) AS saved",
      [user.id, JSON.stringify(answers), receipt ? "server" : "imported"]);
    return result.rows[0]?.saved ? privateJson({ status: "saved" }) : privateJson({ status: "references" }, 422);
  } catch {
    return privateJson({ status: "unavailable" }, 503);
  }
}
