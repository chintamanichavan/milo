import { WEEKDAY, currentSlot } from './day.ts';
let bad = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`, ok ? '' : `\n  got ${JSON.stringify(got)}\n want ${JSON.stringify(want)}`);
};
const at = (h, m) => WEEKDAY[currentSlot(h * 60 + m)].title;
t('5:40 is wake', at(5, 40), 'Wake, weigh in');
t('5:39 is still last night', at(5, 39), 'Lights out');
t('noon is the lunch box', at(12, 0), 'Lunch box');
t('3 pm is still the snack', at(15, 0), 'Snack');
t('6:15 pm is training', at(18, 15), 'Train');
t('10:30 pm is lights out', at(22, 30), 'Lights out');
t('times only go forward', WEEKDAY.every((s, i) => i === 0 || s.min > WEEKDAY[i - 1].min), true);
console.log(bad ? `${bad} FAILED` : 'day: all green');
process.exit(bad ? 1 : 0);
