/**
 * Road to 25 April: week 1 starts Monday 4 January 2027; the race is Sunday 25 April, 8 am.
 * No imports, so the tests can load it straight into node.
 */
export const ROAD_START = new Date(2027, 0, 4);
export const RACE_DAY = new Date(2027, 3, 25);
export const RACE_LINE = '8 am, Ravenswood Run 5K';

const DAY_MS = 86_400_000;
const dayNumber = (d: Date): number => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);

/** whole days from d to race day; negative once it has passed */
export const daysToRace = (d: Date): number => dayNumber(RACE_DAY) - dayNumber(d);

/** which week of the road d falls in: 0 before it starts, 17 after it ends */
export const roadWeekOn = (d: Date): number => {
  const week = Math.floor((dayNumber(d) - dayNumber(ROAD_START)) / 7) + 1;
  return Math.max(0, Math.min(17, week));
};

/** weeks 4, 8 and 12 are easy: runs cut by a quarter, and lifting gets lighter too */
export const isEasyRoadWeek = (week: number): boolean => week >= 1 && week <= 12 && week % 4 === 0;

export interface Effort {
  date: string;
  durationSec: number;
  distanceKm?: number;
}

/**
 * The ten percent rule: a run more than a tenth longer than the longest in the last 30 days,
 * by time or by distance. Returns the earlier longest, or null when there is nothing to say.
 */
export function bigJump(run: Effort, history: Effort[]): { by: 'time' | 'distance' } | null {
  const end = new Date(run.date).getTime();
  const recent = history.filter((h) => {
    const t = new Date(h.date).getTime();
    return t < end && end - t <= 30 * DAY_MS;
  });
  if (!recent.length) return null;
  const longest = Math.max(...recent.map((h) => h.durationSec));
  if (run.durationSec > longest * 1.1) return { by: 'time' };
  const far = Math.max(...recent.map((h) => h.distanceKm ?? 0));
  if (far > 0 && (run.distanceKm ?? 0) > far * 1.1) return { by: 'distance' };
  return null;
}
