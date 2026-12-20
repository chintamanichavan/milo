import { EVERY_LIFT, SAME_DAY, STRENGTH } from '../plan/train';
import { LIBRARY, type Exercise, type Gear } from './library';

export type { Exercise, Gear };
export { LIBRARY };

export interface RoutineItem {
  exerciseId: string;
  sets: number;
  low: number;
  high: number;
  /** exercises sharing a group number are a superset */
  group?: number;
  restSec?: number;
  note?: string;
  /** target RPE for autoregulation */
  rpe?: number;
}

export interface Routine {
  id: string;
  name: string;
  items: RoutineItem[];
  folder?: string;
  tags?: string[];
  /** generated plans carry their shape */
  phase?: string;
  weekOfBlock?: number;
  deload?: boolean;
  /** a few words shown on the board before you start */
  note?: string;
  /** left out of the turn-taking: it is there when you want it */
  optional?: boolean;
}

export const REST_DEFAULT = 90;

export const item = (
  exerciseId: string,
  sets = 3,
  low = 8,
  high = 12,
  extra: Partial<RoutineItem> = {},
): RoutineItem => ({ exerciseId, sets, low, high, ...extra });

/** the folder for routines that are put away; their history stays */
export const OLD_FOLDER = 'Old';
export const PLAN_FOLDER = 'Fat-loss plan';

/** the routines that take turns: not put away, not optional */
export const inRotation = (r: Routine): boolean => r.folder !== OLD_FOLDER && !r.optional;

const PLAN_NOTE = `${EVERY_LIFT} ${SAME_DAY}`;

/** Strength A, B and C, built from the plan text so the two never drift apart */
export const PLAN_ROUTINES = (): Routine[] =>
  STRENGTH.map((session) => {
    let group = 0;
    const items = session.lines.flatMap((line) => {
      const together = line.items.length > 1 ? ++group : undefined;
      return line.items.map((i) =>
        item(i.ex, i.sets, i.low, i.high, {
          rpe: 8,
          ...(together ? { group: together } : {}),
          ...(i.note ? { note: i.note } : {}),
        }),
      );
    });
    return {
      id: session.id,
      name: session.name,
      folder: PLAN_FOLDER,
      items,
      note: session.summary ? `${session.summary} ${PLAN_NOTE}` : PLAN_NOTE,
      ...(session.optional ? { optional: true } : {}),
    };
  });

export const DEFAULT_ROUTINES: Routine[] = PLAN_ROUTINES();

/** rep-range presets offered when editing a routine */
export const REP_PRESETS: { name: string; low: number; high: number }[] = [
  { name: 'strength', low: 4, high: 6 },
  { name: 'hypertrophy', low: 8, high: 12 },
  { name: 'endurance', low: 12, high: 20 },
];

export const byMuscle = (muscle: string): Exercise[] =>
  LIBRARY.filter((e) => e.muscle === muscle);

/** same muscle first, then same equipment — and only what this gym has in it */
export function alternatives(exercise: Exercise, limit = 8, equipment?: Gear[]): Exercise[] {
  return LIBRARY.filter(
    (e) =>
      e.id !== exercise.id &&
      e.muscle === exercise.muscle &&
      (!equipment || e.gear === 'bodyweight' || equipment.includes(e.gear)),
  )
    .sort((a, b) => Number(b.gear === exercise.gear) - Number(a.gear === exercise.gear))
    .slice(0, limit);
}
