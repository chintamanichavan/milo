/**
 * The weekly page: five systems, 27 boxes, redrawn every Monday and reviewed on Sunday.
 * Days are counted Monday first (0 = Mon … 6 = Sun), the way the paper page is drawn.
 * No imports, so the tests can load it straight into node.
 */

export type System = 'clean' | 'cook' | 'workout' | 'study' | 'move';
export type Kind = 'run' | 'lift' | 'active' | 'long' | 'easy' | 'sport';

export const SYSTEMS: { id: System; label: string }[] = [
  { id: 'clean', label: 'Clean' },
  { id: 'cook', label: 'Cook' },
  { id: 'workout', label: 'Workout' },
  { id: 'study', label: 'Study' },
  { id: 'move', label: 'Move' },
];

export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** one room a day, Sunday off; Saturday's job comes from DEEP */
export const CLEAN: (string | null)[] = [
  'Bathroom: toilet, sink, mirror, shower, fresh hand towel',
  'Bedroom: sheets, bedside, clothes away, wardrobe top',
  'Floors: sweep and mop, before cooking',
  'Kitchen: stove, counters, sink, cabinet fronts, clear dead food',
  'Laundry and dust: wash running while dusting shelves, fan, sills',
  'deep',
  null,
];

/** Saturday's deep job, by week of the month */
export const DEEP = [
  'Fridge inside, dishwasher filter and a hot empty cycle',
  'Windows and grilles',
  'Under bed and sofa, behind furniture',
  'Wardrobe sort-out, bathroom grout, drains',
];

/** one cook a week, on Sunday */
export const COOK: (string | null)[] = [null, null, null, null, null, null, 'Cook for the week: chicken, usal, rice, a dozen eggs, 30–40 min'];

/** four weeknight blocks, then the weekend; Friday evening is for volleyball */
export const STUDY: (string | null)[] = [
  'Study block, 1 h 45 min',
  'Study block, 1 h 45 min',
  'Study block, 1 h 45 min',
  'Study block, 1 h 45 min',
  null,
  'Two study blocks, morning and afternoon',
  'One study block after the run',
];

/** which Move cards a day asks for, besides the evening mobility every day has */
export const MOVE_CARDS: string[][] = [
  ['Power and agility'],
  ['Ankles'],
  ['Shoulders'],
  ['Ankles', 'Yoga or flow'],
  ['Shoulders'],
  [],
  ['Ankles'],
];

export const KINDS: { id: Kind; label: string; line: string }[] = [
  { id: 'run', label: 'Run', line: 'Run day' },
  { id: 'lift', label: 'Lift', line: 'Lift day' },
  { id: 'active', label: 'Active', line: 'Active: yoga or mobility, optional easy run' },
  { id: 'long', label: 'Long', line: 'Long easy run, build towards 5–6 km' },
  { id: 'easy', label: 'Easy', line: 'Easy: a light walk' },
  { id: 'sport', label: 'Sport', line: 'Volleyball. Ankle and shoulder warm-up first.' },
];

/** lift Mon, Wed, Sat; run Tue; yoga Thu; volleyball Fri; long run Sunday */
export const DEFAULT_PLAN: Kind[] = ['lift', 'run', 'lift', 'active', 'sport', 'lift', 'long'];

export const weekday = (d: Date): number => (d.getDay() + 6) % 7;

export function due(system: System, day: number): boolean {
  if (system === 'clean') return CLEAN[day] !== null;
  if (system === 'cook') return COOK[day] !== null;
  if (system === 'study') return STUDY[day] !== null;
  return true;
}

/** boxes on a full week: 6 clean, 1 cook, 7 workout, 6 study, 7 move */
export const MAX = SYSTEMS.reduce((n, s) => n + DAYS.filter((_, d) => due(s.id, d)).length, 0);

export function deepTask(d: Date): string {
  return DEEP[Math.floor((d.getDate() - 1) / 7) % DEEP.length];
}

export function cleanTask(d: Date): string | null {
  const job = CLEAN[weekday(d)];
  return job === 'deep' ? `Deep: ${deepTask(d)}` : job;
}

/** midnight on the Monday that starts d's week */
export function mondayOf(d: Date): Date {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  m.setDate(m.getDate() - weekday(m));
  return m;
}

/** the Monday before that one, by the calendar: a week with a clock change is not 168 hours */
export function previousMonday(d: Date): Date {
  const m = mondayOf(d);
  m.setDate(m.getDate() - 7);
  return m;
}

export const weekDates = (d: Date): Date[] => {
  const m = mondayOf(d);
  return DAYS.map((_, i) => new Date(m.getFullYear(), m.getMonth(), m.getDate() + i));
};

/** Run's reminder counts Sunday as 0; the week counts Monday as 0 */
export const runDays = (plan: Kind[]): number[] =>
  plan
    .map((k, i) => (k === 'run' || k === 'long' ? (i + 1) % 7 : -1))
    .filter((d) => d >= 0)
    .sort((a, b) => a - b);

/** ticks out of MAX; a box that was not due never counts */
export function score(ticked: (system: System, day: number) => boolean): number {
  let n = 0;
  for (const s of SYSTEMS) for (let d = 0; d < 7; d++) if (due(s.id, d) && ticked(s.id, d)) n++;
  return n;
}
