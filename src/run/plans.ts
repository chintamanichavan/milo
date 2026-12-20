import { planFor, type Plan, type Segment } from './weeks';
import { clock } from '../ui/time';

export interface Programme {
  id: string;
  name: string;
  blurb: string;
  weeks: number;
  runsPerWeek: number;
  /** what the badge for a finished week is called */
  badge: string;
  plan: (week: number, run: number) => Plan;
}

const r = (sec: number, extra: Partial<Segment> = {}): Segment => ({ kind: 'run', sec, ...extra });
const w = (sec: number): Segment => ({ kind: 'walk', sec });
const WARM = w(300);
const COOL = w(300);

const wrap = (
  id: string,
  week: number,
  run: number,
  label: string,
  watch: string,
  mid: Segment[],
): Plan => {
  const segments = [WARM, ...mid, COOL];
  return {
    week,
    run,
    label,
    watch,
    segments,
    totalSec: segments.reduce((s, x) => s + x.sec, 0),
    programme: id,
  };
};

/** Stepping Stones: one steady run, cadence rising week by week. */
function stones(week: number, run: number): Plan {
  const bpm = 150 + (week - 1) * 5;
  const minutes = 25 + week * 2 + (run - 1);
  return wrap(
    'stones',
    week,
    run,
    `${minutes}′ at a steady rhythm, ${bpm} steps a minute`,
    `warm-up 5:00 · work ${minutes}:00 · cool-down 5:00`,
    [r(minutes * 60, { effort: 'steady', bpm })],
  );
}

/** Speed: hard minutes with easy minutes between, more of them each week. */
function speed(week: number, run: number): Plan {
  const reps = 5 + week + (run === 3 ? 1 : 0);
  const mid: Segment[] = [];
  for (let i = 0; i < reps; i++) {
    mid.push(r(60, { effort: 'hard' }));
    if (i < reps - 1) mid.push(r(60, { effort: 'easy' }));
  }
  return wrap(
    'speed',
    week,
    run,
    `${reps} × 1′ hard with 1′ easy between`,
    `warm-up 5:00 · ${reps} × (work 1:00 + recover 1:00) · cool-down 5:00`,
    mid,
  );
}

/** Stamina: one long run with the middle lifted. */
function stamina(week: number, run: number): Plan {
  const total = 35 + week * 1 + (run - 1);
  const block = Math.round((total * 60) / 3);
  return wrap(
    'stamina',
    week,
    run,
    `${total}′ continuous — easy, steady, then easy again`,
    `warm-up 5:00 · work ${total}:00 · cool-down 5:00`,
    [
      r(block, { effort: 'easy' }),
      r(block, { effort: 'steady' }),
      r(total * 60 - block * 2, { effort: 'easy' }),
    ],
  );
}

/** Bridge to 5K: one long run a week, the last one measured in kilometres. */
function bridge(week: number, run: number): Plan {
  if (week === 3 && run === 1)
    return wrap(
      'bridge',
      week,
      run,
      '5 kilometres, however long it takes',
      'warm-up 5:00 · work: 5 km · cool-down 5:00',
      [r(45 * 60, { effort: 'steady', untilKm: 5 })],
    );
  const minutes = week === 1 ? 32 : 35;
  return wrap(
    'bridge',
    week,
    run,
    `${minutes}′ steady, building towards 5 km`,
    `warm-up 5:00 · work ${minutes}:00 · cool-down 5:00`,
    [r(minutes * 60, { effort: 'steady' })],
  );
}

/** how a run reads on the Watch, built from its segments */
function recipe(segments: Segment[]): string {
  return segments
    .map((s, i) => {
      if (i === 0) return `warm-up ${clock(s.sec)}`;
      if (i === segments.length - 1) return `cool-down ${clock(s.sec)}`;
      if (s.untilKm) return `work: ${s.untilKm} km`;
      return `${s.kind === 'run' ? 'work' : 'recover'} ${clock(s.sec)}`;
    })
    .join(' · ');
}

/** every run block cut by a quarter, to the nearest five seconds; walks stay as they were */
function cut(plan: Plan): Plan {
  const segments = plan.segments.map((s) =>
    s.kind === 'run' ? { ...s, sec: Math.round((s.sec * 0.75) / 5) * 5 } : s,
  );
  return {
    ...plan,
    label: `Easy week: ${plan.label.charAt(0).toLowerCase()}${plan.label.slice(1)}, each run a quarter shorter`,
    watch: recipe(segments),
    segments,
    totalSec: segments.reduce((sum, s) => sum + s.sec, 0),
  };
}

const STRIDES = 'then 4 relaxed strides of 20 seconds';

const withStrides = (plan: Plan): Plan => ({
  ...plan,
  label: `${plan.label}, ${STRIDES}`,
  watch: `${plan.watch} · ${STRIDES}`,
});

const harder = (plan: Plan): Plan => {
  const segments = plan.segments.map((s) => (s.kind === 'run' ? { ...s, effort: 'hard' as const } : s));
  return { ...plan, label: `A harder run: ${plan.label.charAt(0).toLowerCase()}${plan.label.slice(1)}`, segments };
};

/** the Couch to 5K session behind a road week; run 1 is Tuesday, run 2 is Sunday */
const fromC25k = (c25kWeek: number, run: number): Plan => planFor(c25kWeek, run === 1 ? 1 : 3);

/** Weeks 13 to 16 are the road's own. */
function sharpen(week: number, run: number): Plan {
  if (week === 13 || week === 14) {
    if (run === 1) {
      const tempo = week === 13 ? 600 : 900;
      const minutes = tempo / 60;
      return wrap('road', week, run, `Tempo: ${minutes}′ comfortably hard between two easy five-minute runs`,
        `warm-up 5:00 · work 5:00 · work ${clock(tempo)} (tempo) · work 5:00 · cool-down 5:00`,
        [r(300, { effort: 'easy' }), r(tempo, { effort: 'hard' }), r(300, { effort: 'easy' })]);
    }
    const km = week === 13 ? 5 : 6;
    return wrap('road', week, run, `Long easy run: ${km} kilometres, however long it takes`,
      `warm-up 5:00 · work: ${km} km · cool-down 5:00`,
      [r(km * 9 * 60, { effort: 'easy', untilKm: km })]);
  }
  if (week === 15) {
    if (run === 1)
      return wrap('road', week, run, 'Race pace: three five-minute efforts, two minutes easy between',
        'warm-up 5:00 · 3 × (work 5:00 + recover 2:00) · cool-down 5:00',
        [r(300, { effort: 'hard' }), w(120), r(300, { effort: 'hard' }), w(120), r(300, { effort: 'hard' })]);
    return wrap('road', week, run, 'Twenty minutes, easy and relaxed', 'warm-up 5:00 · work 20:00 · cool-down 5:00',
      [r(1200, { effort: 'easy' })]);
  }
  if (run === 1)
    return withStrides(wrap('road', week, run, 'Fifteen minutes easy', 'warm-up 5:00 · work 15:00 · cool-down 5:00',
      [r(900, { effort: 'easy' })]));
  return wrap('road', week, run, 'Race day: Ravenswood Run 5K, 8 am', 'warm-up 5:00 · work: 5 km · cool-down 5:00',
    [r(45 * 60, { effort: 'steady', untilKm: 5 })]);
}

/** Road to 25 April: sixteen weeks, Tuesday and Sunday, ending at the Ravenswood Run 5K. */
function road(week: number, run: number): Plan {
  const as = (plan: Plan): Plan => ({ ...plan, week, run, programme: 'road' });
  if (week <= 3) return as(fromC25k(week, run));
  if (week === 4) return as(cut(fromC25k(3, run)));
  if (week <= 7) return as(withStrides(fromC25k(week - 1, run)));
  if (week === 8) return as(cut(fromC25k(6, run)));
  if (week <= 11) {
    const plan = fromC25k(week - 2, run);
    return as(run === 1 ? harder(plan) : plan);
  }
  if (week === 12) return as(cut(fromC25k(9, run)));
  return as(sharpen(week, run));
}

export const PROGRAMMES: Programme[] = [
  {
    id: 'road',
    name: 'Road to 25 April',
    blurb: 'Sixteen weeks to the Ravenswood Run 5K. Tuesday easy, Sunday long. A Thursday easy run is optional: add it by hand.',
    weeks: 16,
    runsPerWeek: 2,
    badge: 'week',
    plan: road,
  },
  {
    id: 'c25k',
    name: 'Couch to 5K',
    blurb: 'Nine weeks from walking to a half hour of running.',
    weeks: 9,
    runsPerWeek: 3,
    badge: 'week',
    plan: planFor,
  },
  {
    id: 'stones',
    name: 'Stepping Stones',
    blurb: 'Steady rhythm runs. The metronome does the coaching.',
    weeks: 4,
    runsPerWeek: 3,
    badge: 'stone',
    plan: stones,
  },
  {
    id: 'speed',
    name: 'Speed',
    blurb: 'Hard minutes, easy minutes, more of them each week.',
    weeks: 4,
    runsPerWeek: 3,
    badge: 'sprint',
    plan: speed,
  },
  {
    id: 'stamina',
    name: 'Stamina',
    blurb: 'One long run that grows. Effort, not pace.',
    weeks: 4,
    runsPerWeek: 3,
    badge: 'hour',
    plan: stamina,
  },
  {
    id: 'bridge',
    name: 'Bridge to 5K distance',
    blurb: 'Three weeks to the distance itself. The last one is measured in kilometres.',
    weeks: 3,
    runsPerWeek: 1,
    badge: 'bridge',
    plan: bridge,
  },
];

export const programmeById = (id: string): Programme =>
  PROGRAMMES.find((p) => p.id === id) ?? PROGRAMMES.find((p) => p.id === 'c25k')!;

export const planOf = (programme: string, week: number, run: number): Plan =>
  programmeById(programme).plan(week, run);
