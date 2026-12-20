/**
 * Your day, word for word from the plan page Day. Times are minutes after midnight.
 * No imports, so anything can load it.
 */
export interface Slot {
  at: string;
  min: number;
  title: string;
  note: string;
  /** the Train slot shows today's session from the week */
  train?: boolean;
  /** where the slot can take you */
  href?: string;
}

export const DAY_PAGE = {
  eyebrow: '6 · YOUR DAY',
  title: 'Work 6:50–5:30. Train, eat, study, sleep.',
  lead: 'A weekday built around your work hours. Assumes up to 30 minutes of riding each way and lights out at 10 pm.',
  weekday: 'Weekday',
  saturday: { title: 'Saturday', lines: ['Wake by 7, within about an hour of weekdays', 'Two study blocks, morning and afternoon', 'Groceries from the fixed list, about 45 min', 'Rest from training'] },
  sunday: { title: 'Sunday', lines: ['Long easy run on the Lakefront', '30–40 minute cook, fill the boxes', 'One study block after the run', 'Lights out by 10 for Monday'] },
  study: {
    title: 'About 10 hours of study a week',
    line: 'Four weeknight blocks of 1 h 45 min, plus three weekend blocks. Friday evening stays free for volleyball. Exam weeks: drop the runs, keep the lifts short, eat at maintenance.',
  },
};

export const WEEKDAY: Slot[] = [
  { at: '5:40 am', min: 340, title: 'Wake, weigh in', note: 'One minute on the scale, same time every day.', href: '#/lift/body' },
  { at: '5:50 am', min: 350, title: 'Breakfast and coffee', note: 'Same bowl daily: 250 g Greek yogurt or thick curd, ½ cup frozen berries, 1 tbsp roasted chana. 2 minutes. Grab the lunch box.' },
  { at: '6:20 am', min: 380, title: 'E-bike to work', note: 'Low assist, morning daylight.' },
  { at: '6:50 am', min: 410, title: 'Work', note: 'Second coffee only before 9 am. Water bottle on the desk.' },
  { at: '12:00 pm', min: 720, title: 'Lunch box', note: 'Chicken, rice, palak varan. Then 10 minutes outside.' },
  { at: '2:00 pm', min: 840, title: 'Snack', note: 'Protein filter coffee and an orange. Last caffeine of the day.' },
  { at: '5:30 pm', min: 1050, title: 'Ride home', note: 'More assist on Thursday and Friday for fresh legs.' },
  { at: '6:00 pm', min: 1080, title: 'Train', note: 'Mon, Wed: strength, 30–45 min. Tue: easy run, 20–30 min. Thu: yoga or mobility. Fri: volleyball.', train: true },
  { at: '7:00 pm', min: 1140, title: 'Dinner', note: 'Prawns in the air fryer, 2 min hands-on, or a reheated box. Rice and koshimbir.' },
  { at: '7:30 pm', min: 1170, title: 'Study block, 1 h 45 min', note: 'Right after training, when attention gets its small lift. Phone in another room.' },
  { at: '9:15 pm', min: 1275, title: 'Reset', note: "Move tomorrow's boxes to the fridge, lay out clothes, log meals." },
  { at: '9:30 pm', min: 1290, title: 'Wind down', note: 'Screens off. Read, stretch, or a call home.' },
  { at: '10:00 pm', min: 1320, title: 'Lights out', note: '7 h 40 min until the 5:40 alarm.' },
];

/** the slot the clock is in: the last one that has started; before the first, last night's lights out */
export function currentSlot(minutes: number): number {
  let at = WEEKDAY.length - 1;
  WEEKDAY.forEach((s, i) => {
    if (s.min <= minutes) at = i;
  });
  return at;
}
