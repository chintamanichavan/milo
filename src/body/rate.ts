/**
 * Weigh in every day; read the week. One day's number is never the headline.
 * No imports, so the tests can load it straight into node.
 */
export interface Reading {
  date: string;
  lb: number;
}

const day = (key: string): number => Math.round(Date.parse(`${key}T00:00:00Z`) / 86_400_000);

/** the mean of the readings in the seven days ending on `end` (a "YYYY-MM-DD" key), or null if there are none */
export function averageOf(readings: Reading[], end: string, back = 0): number | null {
  const last = day(end) - back;
  const inside = readings.filter((r) => day(r.date) <= last && day(r.date) > last - 7);
  return inside.length ? inside.reduce((s, r) => s + r.lb, 0) / inside.length : null;
}

export interface Week {
  average: number | null;
  /** percent of body weight per week; negative is losing */
  ratePct: number | null;
}

export function thisWeek(readings: Reading[], today: string): Week {
  const average = averageOf(readings, today);
  const before = averageOf(readings, today, 7);
  return { average, ratePct: average !== null && before !== null ? ((average - before) / before) * 100 : null };
}

/** calm words for the rate, both ways: the target is 0.5–0.7% a week */
export function rateNote(ratePct: number | null): string {
  if (ratePct === null) return 'Weigh in most days. After two weeks you will see your weekly rate.';
  const loss = -ratePct;
  if (loss > 1) return 'Faster than 1% a week costs muscle. Eat a little more.';
  if (loss > 0.7) return 'A little faster than 0.5–0.7% a week. That is fine for now.';
  if (loss >= 0.5) return 'Right on the 0.5–0.7% a week target.';
  if (loss > 0) return 'A little slower than 0.5–0.7% a week. Give it another week.';
  return 'Steady or up this week. One week says little. Look at two or three.';
}

export const WAIST_GOAL_IN = 90 / 2.54;

/** days since the last waist reading, or null if there is none */
export function waistAge(waists: { date: string }[], today: string): number | null {
  const last = waists.map((w) => w.date).sort().at(-1);
  return last ? day(today) - day(last) : null;
}
