import type { RoutineItem } from './data';

export type SetType = 'w' | 'n' | 'f' | 'd';

export interface SetLog {
  weightLb: number;
  reps: number;
  done: boolean;
  /** warm-up, normal, failure, drop set */
  type?: SetType;
  /** how hard that set was, 6 to 10 */
  rpe?: number;
}

export type Move = 'new' | 'up' | 'hold' | 'down';

export interface Suggestion {
  weightLb: number | null;
  move: Move;
  /** one plain sentence, shown as-is */
  why: string;
}

/** one step up that exercise's ladder */
const up = (lb: number, inc: number): number => (inc > 0 ? lb + inc : lb);

/** a fraction off, in whole steps, never below one step */
const down = (lb: number, inc: number, fraction: number): number => {
  if (inc <= 0) return lb;
  const drop = Math.max(inc, Math.round((lb * fraction) / inc) * inc);
  return Math.min(lb, Math.max(inc, lb - drop));
};

const BACK_OFF = 0.1;
const DELOAD = 0.15;
/** RPE: every set at least GRIND earns no step, every set at most EASY earns two */
const GRIND = 9.5;
const EASY = 7;

/** a deload does one set fewer, but always one */
export const deloadSets = (sets: number): number => Math.max(1, sets - 1);

/** warm-ups never count towards progression, volume or records */
const working = (sets: SetLog[]): SetLog[] =>
  sets.filter((s) => s.done && s.reps > 0 && s.type !== 'w');

/** the sets the plan is judged on: a drop set is lighter and shorter on purpose */
const straight = (sets: SetLog[]): SetLog[] => working(sets).filter((s) => s.type !== 'd');

export interface SuggestOptions {
  /** target RPE for the working sets, if the routine has one */
  rpe?: number;
  /** a deload asks for less, on purpose */
  deload?: boolean;
  /** the latest session was a deload, so `past` ends with the one before it */
  afterDeload?: boolean;
}

/** Double progression: earn the top of the rep range on every set, then add weight.
 *  `past` is that exercise's set lists, oldest first, without deloads. */
export function suggest(
  past: SetLog[][],
  item: RoutineItem,
  inc: number,
  options: SuggestOptions = {},
): Suggestion {
  const logs = past.filter((sets) => straight(sets).length > 0);
  const last = logs.at(-1);
  if (!last)
    return {
      weightLb: null,
      move: 'new',
      why: 'First time on this one — find a weight where the last two reps are hard.',
    };

  const sets = straight(last);
  const weight = Math.max(...sets.map((s) => s.weightLb));
  const reps = sets.map((s) => s.reps);
  const list = reps.join(', ');
  const rpes = sets.map((s) => s.rpe).filter((r): r is number => typeof r === 'number');

  if (options.deload) {
    const light = down(weight, inc, DELOAD);
    const changes = [
      ...(light < weight ? [`${light} lb instead of ${weight}`] : []),
      ...(deloadSets(item.sets) < item.sets ? ['one set fewer'] : []),
      'leave two reps in the tank',
    ];
    return { weightLb: light, move: light < weight ? 'down' : 'hold', why: `Deload: ${changes.join(', ')}.` };
  }

  // a drop set fills a planned slot, but only straight sets have to reach the top
  if (working(last).length >= item.sets && reps.every((r) => r >= item.high)) {
    // with every set rated, how it felt decides the size of the step
    const rated = rpes.length === sets.length;
    if (rated && Math.min(...rpes) >= GRIND)
      return {
        weightLb: weight,
        move: 'hold',
        why: `Hit ${list}, but every set was RPE ${GRIND} or more — same weight until it feels easier.`,
      };
    if (rated && Math.max(...rpes) <= EASY)
      return {
        weightLb: up(up(weight, inc), inc),
        move: 'up',
        why: `${list} at RPE ${Math.max(...rpes)} or less — two steps up this time.`,
      };
    return {
      weightLb: up(weight, inc),
      move: 'up',
      why: `Hit ${list} at ${weight} lb — time to go up.`,
    };
  }

  const short = (log: SetLog[] | undefined): boolean => {
    return !!log && straight(log).some((x) => x.reps < item.low);
  };
  if (short(last) && short(logs.at(-2)))
    return {
      weightLb: down(weight, inc, BACK_OFF),
      move: 'down',
      why: `Two sessions under ${item.low} reps — drop ten percent and build it back.`,
    };

  return {
    weightLb: weight,
    move: 'hold',
    why: `${options.afterDeload ? 'Before the deload' : 'Last time'} was ${list} at ${weight} lb — same weight, chase ${item.high} across all sets.`,
  };
}
