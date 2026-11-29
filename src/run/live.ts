import { LIVE_KEY } from '../keys';
import type { TrackState } from './gps';

/** The run in progress, kept in storage so a reload or a closed app cannot lose it. */
export interface LiveRun {
  programme: string;
  week: number;
  run: number;
  startedAt: number;
  pausedAt: number | null;
  pausedFor: number;
  /** when this was written; the app was certainly open then */
  seenAt: number;
  halfwaySaid: boolean;
  cues: [number, string][];
  track?: TrackState;
}

/** An absence shorter than this is a reload and the clock runs on; a longer one counts as a pause. */
const RELOAD_MS = 15_000;

export function loadLive(): LiveRun | null {
  try {
    const live = JSON.parse(localStorage.getItem(LIVE_KEY) ?? 'null') as LiveRun | null;
    return live && Number.isFinite(live.startedAt) && Number.isFinite(live.seenAt) ? live : null;
  } catch {
    return null;
  }
}

export function saveLive(live: LiveRun): void {
  try {
    localStorage.setItem(LIVE_KEY, JSON.stringify(live));
  } catch {
    // a full store must not stop the run on screen
  }
}

export const clearLive = (): void => localStorage.removeItem(LIVE_KEY);

/** Where the run stands after being away: still going, or paused at the moment it was last seen. */
export function resumedPause(live: LiveRun, at: number): number | null {
  if (live.pausedAt !== null) return live.pausedAt;
  const away = at - live.seenAt;
  return away >= 0 && away < RELOAD_MS ? null : live.seenAt;
}

export const liveHref = (live: LiveRun): string => `#/run/${live.programme}/${live.week}/${live.run}`;
