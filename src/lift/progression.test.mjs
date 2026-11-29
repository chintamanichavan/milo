import { deloadSets, suggest } from './progression.ts';
const item = { exerciseId: 'bench', sets: 3, low: 8, high: 12 };
const S = (w, ...reps) => reps.map((r) => ({ weightLb: w, reps: r, done: true }));
let bad = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`, ok ? '' : `\n  got ${JSON.stringify(got)}\n want ${JSON.stringify(want)}`);
};
t('first time', suggest([], item, 5).move, 'new');
t('first time weight', suggest([], item, 5).weightLb, null);
t('all at top of range goes up', suggest([S(105, 12, 12, 12)], item, 5).weightLb, 110);
t('one set short holds', suggest([S(105, 12, 11, 12)], item, 5).move, 'hold');
t('holds the same weight', suggest([S(105, 12, 11, 12)], item, 5).weightLb, 105);
t('one bad session holds', suggest([S(105, 10, 10, 10), S(105, 7, 7, 6)], item, 5).move, 'hold');
t('two bad sessions back off', suggest([S(105, 7, 6, 6), S(105, 7, 7, 6)], item, 5).move, 'down');
t('back off drops whole steps', suggest([S(105, 7, 6, 6), S(105, 7, 7, 6)], item, 5).weightLb, 95);
t('back off on a 10 lb ladder', suggest([S(135, 7, 6, 6), S(135, 7, 7, 6)], item, 10).weightLb, 125);
t('bodyweight keeps its weight', suggest([S(0, 12, 12, 12)], item, 0).weightLb, 0);
t('too few sets logged holds', suggest([S(105, 12, 12)], item, 5).move, 'hold');
t('a 10 lb ladder steps by exactly 10', suggest([S(135, 12, 12, 12)], item, 10).weightLb, 145);
t('rounds dumbbell jumps', suggest([S(35, 12, 12, 12)], item, 2.5).weightLb, 37.5);

/* deloads */
t('a deload is fifteen percent off', suggest([S(200, 10, 10, 10)], item, 5, { deload: true }).weightLb, 170);
t('in whole steps', suggest([S(135, 10, 10, 10)], item, 10, { deload: true }).weightLb, 115);
t('a light weight drops one step', suggest([S(20, 10, 10, 10)], item, 5, { deload: true }).weightLb, 15);
t('a deload never adds weight', suggest([S(2.5, 10, 10, 10)], item, 5, { deload: true }).weightLb, 2.5);
t('a deload says what it does', suggest([S(200, 10, 10, 10)], item, 5, { deload: true }).why, 'Deload: 170 lb instead of 200, one set fewer, leave two reps in the tank.');
t('bodyweight only loses a set', suggest([S(0, 10, 10, 10)], item, 0, { deload: true }).why, 'Deload: one set fewer, leave two reps in the tank.');
t('one set fewer, never none', [deloadSets(3), deloadSets(1)], [2, 1]);
t('after it, the words do not call the old weight last time', suggest([S(200, 10, 10, 10)], item, 5, { afterDeload: true }).why.startsWith('Before the deload was'), true);
console.log(bad ? `${bad} FAILED` : 'progression: all green');
process.exit(bad ? 1 : 0);
