/**
 * The fitness plan, word for word from the plan pages Week, Train and Move.
 * One source: Lift builds its routines from STRENGTH, Week draws its pages from the rest.
 * No imports, so anything can load it.
 */

/** the Train page's week; where Week and Train differ, Train wins */
export const TRAIN_WEEK: { day: string; title: string; sub: string; also?: string }[] = [
  { day: 'Mon', title: 'Strength A', sub: 'Lower body + power, 45 min' },
  { day: 'Tue', title: 'Easy run', sub: '20–35 min + 5 min balance' },
  { day: 'Wed', title: 'Strength B', sub: 'Upper body + shoulders and arms, 40 min' },
  { day: 'Thu', title: 'Recovery', sub: 'Yoga or mobility; optional easy run' },
  { day: 'Fri', title: 'Volleyball', sub: 'Ankle and shoulder warm-up first', also: 'Eat at maintenance today' },
  { day: 'Sat', title: 'Strength C', sub: 'Optional, 25–35 min' },
  { day: 'Sun', title: 'Long easy run', sub: 'Build towards 5–6 km' },
];

export const WEEK_PAGE = {
  eyebrow: '2 OF 5 · YOUR WEEK',
  title: 'Lift twice. Run twice. Play Friday.',
  lead: 'Strength training decides whether the weight you lose is fat or muscle.',
  eachSession: {
    title: 'Each strength session',
    lines: ['Squat or leg press', 'Hip hinge, such as a deadlift', 'Press', 'Row'],
    foot: '3 hard sets each. Full sessions on page 7.',
  },
  friday: {
    title: 'Friday fuelling',
    lines: [
      '2–3 hours before: your biggest rice serving of the day.',
      'Within 2 hours after: 25–40 g protein, such as prawns or chicken with rice.',
      'Take the calorie deficit on rest and easy days.',
    ],
  },
  road: {
    title: 'Road to a 5k',
    facts: [
      { big: '16 weeks', small: 'from 4 January to race day, run-walk at first' },
      { big: '≤10% longer', small: 'than your longest run in the past 30 days, for any single run' },
      { big: '25 April', small: 'Ravenswood Run 5K, 8 am, registration open' },
    ],
  },
  signs: {
    title: 'Three signs it is working',
    line: 'Weekly average weight falling 0.5–0.7%. Waist shrinking, measured every two weeks, with under 90 cm the goal. Lifts going up.',
  },
};

export interface StrengthItem {
  /** library id */
  ex: string;
  sets: number;
  low: number;
  high: number;
  note?: string;
}

export interface StrengthLine {
  label: string;
  text: string;
  /** one item, or two that are done together */
  items: StrengthItem[];
}

export interface StrengthSession {
  id: string;
  name: string;
  heading: string;
  lines: StrengthLine[];
  /** Strength C is a sentence, not a list */
  summary?: string;
  optional?: boolean;
}

const one = (
  label: string,
  text: string,
  ex: string,
  sets: number,
  low: number,
  high: number,
  note?: string,
): StrengthLine => ({
  label,
  text,
  items: [{ ex, sets, low, high, ...(note ? { note } : {}) }],
});

export const STRENGTH: StrengthSession[] = [
  {
    id: 'str-a',
    name: 'Strength A',
    heading: 'Strength A · Mon',
    lines: [
      one('Squat or leg press', '3 × 6–10', 'squat', 3, 6, 10),
      one('Romanian deadlift', '3 × 8–10', 'rdl', 3, 8, 10),
      one('Bench or DB press', '3 × 8–12', 'db-bench', 3, 8, 12),
      one('Chest-supported row', '3 × 8–12', 'chest-row', 3, 8, 12),
      {
        label: 'Calf raise + Pallof press',
        text: '2 rounds',
        items: [
          { ex: 'calf-raise', sets: 2, low: 10, high: 15 },
          { ex: 'pallof', sets: 2, low: 10, high: 12 },
        ],
      },
    ],
  },
  {
    id: 'str-b',
    name: 'Strength B',
    heading: 'Strength B · Wed',
    lines: [
      one('Overhead press', '3 × 6–10', 'ohp', 3, 6, 10),
      one('Pull-up or pulldown', '3 × 6–12', 'pulldown', 3, 6, 12),
      one('Split squat or hip thrust', '3 × 8–12', 'split-squat', 3, 8, 12),
      one('Incline DB press', '2–3 × 8–12', 'db-incline', 3, 8, 12),
      {
        label: 'Lateral raise + face pull',
        text: '3 × 12–20',
        items: [
          { ex: 'lateral-raise', sets: 3, low: 12, high: 20 },
          { ex: 'face-pull', sets: 3, low: 12, high: 20 },
        ],
      },
      {
        label: 'Curl + triceps',
        text: '2 × 10–15',
        items: [
          { ex: 'db-curl', sets: 2, low: 10, high: 15 },
          { ex: 'pushdown', sets: 2, low: 10, high: 15 },
        ],
      },
    ],
  },
  {
    id: 'str-c',
    name: 'Strength C',
    heading: 'Strength C · Sat, optional',
    summary: 'Push-ups, chin-ups or rows, landmine press, carries, planks, lateral raises. Skip it if Friday was hard.',
    optional: true,
    lines: [
      one('Push-ups', '3 sets', 'pushup', 3, 8, 15),
      one('Chin-ups or rows', '3 sets', 'chinup', 3, 4, 8),
      one('Landmine press', '3 sets', 'landmine-press', 3, 8, 12),
      one('Carries', '3 sets', 'suitcase-carry', 3, 30, 60, 'Seconds per side'),
      one('Planks', '3 sets', 'plank', 3, 30, 60, 'Seconds'),
      one('Lateral raises', '3 sets', 'lateral-raise', 3, 12, 20),
    ],
  },
];

export const EVERY_LIFT = 'Every lift: 3 hard sets, 1–3 reps short of failure. Add reps first, then weight.';

export const CARDIO = {
  title: 'Cardio is already built in',
  total: '~7.5 h a week',
  parts: [
    { label: 'E-bike commute', about: 'about 300 min', min: 300 },
    { label: 'Runs', about: 'about 75 min', min: 75 },
    { label: 'Volleyball', about: 'about 75 min', min: 75 },
  ],
  foot: 'The commute alone covers the 250–300 min a week recommended for weight loss. Runs build the 5K; volleyball trains agility. No extra cardio needed.',
};

export const SAME_DAY = 'If a run and a lift share a day, lift first. Keep jump work away from runs.';

export const TRAIN_PAGE = { eyebrow: '7 · TRAIN', title: 'Ten hard sets a muscle. Easy runs. Sleep.', lead: 'The upgraded week for an athletic build: lower and upper days, a third run, and prehab built in.' };

export const MOVE_PAGE = {
  eyebrow: '8 · MOVE',
  title: 'Mobile, quick and hard to injure.',
  lead: 'Ten minutes of mobility a day, prehab for volleyball, and a 16-week road to race day.',
  cards: [
    { title: 'Warm-up', when: '8 min, every session', how: 'Leg swings, lunges with a twist, hip openers, arm circles. Holds under 60 s.' },
    { title: 'Evening mobility', when: '10 min, daily', how: 'Couch stretch, 90/90 hips, thoracic rotations, sleeper stretch, deep-squat hold.' },
    { title: 'Ankles', when: '5 min, 3 times a week', how: 'Single-leg balance, eyes closed or on a pillow. Cuts repeat sprains.' },
    { title: 'Shoulders', when: 'Wed and before volleyball', how: 'Band external rotation, face pulls, shoulder-blade control.' },
    { title: 'Power and agility', when: 'Mon, 30–40 contacts', how: 'Snap-downs, pogo hops, lateral bound-and-stick, 5-10-5 shuttle.' },
    { title: 'Yoga or flow', when: 'Thu, 15–20 min', how: 'Full-body, easy pace. Helps mood as well as range.' },
  ],
  jumps: { big: '≤250', small: 'jumps a week, volleyball included', foot: 'Ladder drills are footwork practice; no trial shows they prevent injury.' },
  road: {
    title: 'Road to 25 April',
    sub: '4 Jan → race Sun 25 Apr 2027',
    weeks: 16,
    phases: [
      { name: 'Wk 1–3 · Build', what: 'Technique, join Couch to 5K' },
      { name: 'Wk 5–7 · Grow', what: '3 sets, strides, Sat session' },
      { name: 'Wk 9–11 · Finish C25K', what: '30 min nonstop, 1 harder run' },
      { name: 'Wk 13–14 · Sharpen', what: 'Long run 5–6 km, tempo' },
      { name: 'Wk 15–16 · Taper', what: 'Race pace, then rest' },
      { name: 'Wk 4, 8, 12 · Easy', what: '30–50% fewer sets, runs cut 20–30%' },
    ],
    foot: 'No single run more than 10% longer than your longest in the last 30 days. Icy days: treadmill, indoor track, or swap with a strength day.',
  },
};
