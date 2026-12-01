import { openLocalDatabase } from "./database";

/**
 * The numbers of the home screen in the personal edition, from the answers really saved on this device (and the ones
 * synced from the others): every card answer (study_progress_events) and every rule answer of the advanced study
 * (item_review_events).
 *
 * - Points of the week: since Monday 00:00 (local time), 1 point per answer and 1 more when it was right.
 * - Streak: days in a row with at least one answer, ending today; a day not studied yet does not break it until it ends.
 */
export interface StudyActivityDay {
  day: string; // YYYY-MM-DD, local time
  answers: number;
  correct: number;
}

export interface StudyActivity {
  weeklyPoints: number;
  weeklyAnswers: number;
  weeklyCorrect: number;
  streakDays: number;
  studiedToday: boolean;
}

// Timestamps come as "YYYY-MM-DD HH:MM:SS" (SQLite) or with fractions and "+00" (synced rows): the first 19
// characters are the UTC moment in both, which 'localtime' turns into the day the user lived.
const LOCAL_DAY = "date(substr(created_at, 1, 19), 'localtime')";

export const STUDY_ACTIVITY_DAYS_SQL = `SELECT day, SUM(answers) AS answers, SUM(correct) AS correct FROM (
  SELECT ${LOCAL_DAY} AS day, COUNT(*) AS answers, COALESCE(SUM(correct), 0) AS correct FROM study_progress_events GROUP BY 1
  UNION ALL
  SELECT ${LOCAL_DAY} AS day, COUNT(*) AS answers, COALESCE(SUM(correct), 0) AS correct FROM item_review_events GROUP BY 1
) WHERE day IS NOT NULL GROUP BY day ORDER BY day DESC LIMIT 400`;

export function localDayKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function shiftDays(date: Date, days: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setDate(next.getDate() + days);
  return next;
}

export function computeStudyActivity(days: StudyActivityDay[], now: Date = new Date()): StudyActivity {
  const byDay = new Map<string, StudyActivityDay>();
  for (const row of days) {
    const answers = Number(row.answers) || 0;
    if (answers > 0) byDay.set(row.day, { day: row.day, answers, correct: Number(row.correct) || 0 });
  }

  const sinceMonday = (now.getDay() + 6) % 7; // Monday = 0
  let weeklyAnswers = 0;
  let weeklyCorrect = 0;
  for (let offset = 0; offset <= sinceMonday; offset += 1) {
    const row = byDay.get(localDayKey(shiftDays(now, -offset)));
    if (!row) continue;
    weeklyAnswers += row.answers;
    weeklyCorrect += row.correct;
  }

  const studiedToday = byDay.has(localDayKey(now));
  let streakDays = 0;
  for (let offset = studiedToday ? 0 : 1; byDay.has(localDayKey(shiftDays(now, -offset))); offset += 1) streakDays += 1;

  return { weeklyPoints: weeklyAnswers + weeklyCorrect, weeklyAnswers, weeklyCorrect, streakDays, studiedToday };
}

export async function loadStudyActivity(now: Date = new Date()): Promise<StudyActivity> {
  const db = await openLocalDatabase();
  const days = await db.select<StudyActivityDay[]>(STUDY_ACTIVITY_DAYS_SQL);
  return computeStudyActivity(days, now);
}
