import { PLATE_KEY } from '../keys';
import { mondayOf } from '../week/model';
import { dayKey } from '../ui/time';

export interface PlateState {
  heightCm?: number;
  /** what is ticked, by day */
  days: Record<string, string[]>;
  /** the weekly prep checklist, by that week's Monday */
  prep: Record<string, string[]>;
}

const KEEP_DAYS = 60;

export function loadPlate(): PlateState {
  try {
    const parsed = JSON.parse(localStorage.getItem(PLATE_KEY) ?? 'null') as Partial<PlateState> | null;
    return {
      heightCm: typeof parsed?.heightCm === 'number' ? parsed.heightCm : undefined,
      days: parsed?.days ?? {},
      prep: parsed?.prep ?? {},
    };
  } catch {
    return { days: {}, prep: {} };
  }
}

function save(state: PlateState): void {
  const cutoff = dayKey(new Date(Date.now() - KEEP_DAYS * 86_400_000));
  for (const key of Object.keys(state.days)) if (key < cutoff) delete state.days[key];
  for (const key of Object.keys(state.prep)) if (key < cutoff) delete state.prep[key];
  localStorage.setItem(PLATE_KEY, JSON.stringify(state));
}

const flip = (list: string[] = [], id: string): string[] =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

export function tick(id: string, day = dayKey()): void {
  const state = loadPlate();
  state.days[day] = flip(state.days[day], id);
  if (!state.days[day].length) delete state.days[day];
  save(state);
}

/** the prep list starts empty every Monday */
export const prepWeek = (d: Date): string => dayKey(mondayOf(d));

export function tickPrep(id: string, d = new Date()): void {
  const state = loadPlate();
  const week = prepWeek(d);
  state.prep[week] = flip(state.prep[week], id);
  save(state);
}

export function setHeight(cm: number | undefined): void {
  const state = loadPlate();
  state.heightCm = cm;
  save(state);
}
