export type Kind = 'run' | 'walk';

export interface Segment {
  kind: Kind;
  sec: number;
  /** post-programme plans colour their runs by effort */
  effort?: 'easy' | 'steady' | 'hard';
  /** metronome target for rhythm runs */
  bpm?: number;
  /** run until this distance instead of this clock, when GPS is on */
  untilKm?: number;
}

export interface Plan {
  week: number;
  run: number;
  /** which programme this run belongs to */
  programme?: string;
  label: string;
  segments: Segment[];
  totalSec: number;
}

const WARM_UP = 300;
const COOL_DOWN = 300;

const r = (sec: number): Segment => ({ kind: 'run', sec });
const w = (sec: number): Segment => ({ kind: 'walk', sec });

/** n run blocks, separated by walks. Always starts and ends on a run —
 *  the cool-down walk stands in for the last recovery walk. */
const alt = (n: number, runSec: number, walkSec: number): Segment[] => {
  const out: Segment[] = [];
  for (let i = 0; i < n; i++) {
    if (i > 0) out.push(w(walkSec));
    out.push(r(runSec));
  }
  return out;
};

interface Shape {
  label: string;
  mid: Segment[];
}

/** One entry per week. One shape = all three runs the same. */
const WEEKS: Shape[][] = [
  [
    {
      label: 'Eight one-minute runs, ninety seconds of walking between',
      mid: alt(8, 60, 90),
    },
  ],
  [
    {
      label: 'Six ninety-second runs, two minutes of walking between',
      mid: alt(6, 90, 120),
    },
  ],
  [
    {
      label: 'Ninety seconds, then three minutes of running, twice through',
      mid: [r(90), w(90), r(180), w(180), r(90), w(90), r(180)],
    },
  ],
  [
    {
      label: 'Three minutes, five, three, then five again, walking between',
      mid: [r(180), w(90), r(300), w(150), r(180), w(90), r(300)],
    },
  ],
  [
    {
      label: 'Three five-minute runs, three minutes of walking between',
      mid: alt(3, 300, 180),
    },
    {
      label: 'Two eight-minute runs, five minutes of walking between',
      mid: alt(2, 480, 300),
    },
    { label: 'Twenty minutes of running, no walk breaks', mid: [r(1200)] },
  ],
  [
    {
      label: 'Five minutes, then eight, then five, walking between',
      mid: [r(300), w(180), r(480), w(180), r(300)],
    },
    {
      label: 'Two ten-minute runs, three minutes of walking between',
      mid: alt(2, 600, 180),
    },
    { label: 'Twenty-five minutes of running, no walk breaks', mid: [r(1500)] },
  ],
  [{ label: 'Twenty-five minutes of running, no walk breaks', mid: [r(1500)] }],
  [{ label: 'Twenty-eight minutes of running, no walk breaks', mid: [r(1680)] }],
  [{ label: 'Thirty minutes of running, no walk breaks', mid: [r(1800)] }],
];

export const TOTAL_WEEKS = WEEKS.length;
export const RUNS_PER_WEEK = 3;
export const TOTAL_RUNS = TOTAL_WEEKS * RUNS_PER_WEEK;

export function planFor(week: number, run: number): Plan {
  const shapes = WEEKS[week - 1];
  const shape = shapes[shapes.length === 1 ? 0 : run - 1];
  const segments = [w(WARM_UP), ...shape.mid, w(COOL_DOWN)];
  return {
    week,
    run,
    label: shape.label,
    segments,
    totalSec: segments.reduce((sum, s) => sum + s.sec, 0),
  };
}

/** "29 minutes, warm-up and cool-down walks included" */
export function totalLine(plan: Plan): string {
  return `${Math.round(plan.totalSec / 60)} minutes, warm-up and cool-down walks included`;
}
