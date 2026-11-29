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

/* how hard it felt */
const R = (w, reps, rpes) => S(w, ...reps).map((s, i) => ({ ...s, rpe: rpes[i] }));
const felt = (reps, rpes) => { const s = suggest([R(200, reps, rpes)], item, 5); return [s.weightLb, s.move]; };
t('one hard set does not block a step', felt([12, 12, 12], [7, 8, 9.5]), [205, 'up']);
t('nor does one easy set earn two', felt([12, 12, 12], [7, 8, 9]), [205, 'up']);
t('every set a grind holds', felt([12, 12, 12], [9.5, 10, 10]), [200, 'hold']);
t('every set easy earns two steps', felt([12, 12, 12], [6, 6.5, 7]), [210, 'up']);
t('two steps still need every planned set', felt([12, 12], [6, 6]), [200, 'hold']);
t('a set with no RPE means one plain step', felt([12, 12, 12], [10, 10]), [205, 'up']);
t('missing the reps holds, grind or not', felt([12, 11, 10], [9.5, 10, 10]), [200, 'hold']);
t('two short grinds still back off', suggest([R(105, [7, 6, 6], [10, 10, 10]), R(105, [7, 7, 6], [10, 10, 10])], item, 5).weightLb, 95);

/* drop sets */
const D = (w, reps) => ({ weightLb: w, reps, done: true, type: 'd' });
const W = { weightLb: 45, reps: 10, done: true, type: 'w' };
t('a drop set does not block a step', suggest([[...S(200, 12, 12, 12), D(150, 6)]], item, 5).weightLb, 205);
t('and is not read out with the reps', suggest([[...S(200, 12, 12, 12), D(150, 6)]], item, 5).why, 'Hit 12, 12, 12 at 200 lb — time to go up.');
t('the last planned set can be a drop set', suggest([[...S(200, 12, 12), D(150, 8)]], item, 5).weightLb, 205);
t('a straight set short still holds', suggest([[...S(200, 12, 11), D(150, 20)]], item, 5).move, 'hold');
t('short drop sets never back off', suggest([[...S(200, 10, 10, 10), D(150, 4)], [...S(200, 10, 10, 10), D(150, 4)]], item, 5).move, 'hold');
t('a drop set RPE is ignored', suggest([[...R(200, [12, 12, 12], [6, 6, 7]), { ...D(150, 6), rpe: 10 }]], item, 5).weightLb, 210);
t('a heavier drop set is not the working weight', suggest([[...S(200, 10, 10, 10), D(300, 1)]], item, 5).weightLb, 200);
t('a day of only drop sets or warm-ups is looked past', [suggest([S(200, 10, 10, 10), [D(150, 8)]], item, 5).weightLb, suggest([S(200, 10, 10, 10), [W]], item, 5).weightLb], [200, 200]);
console.log(bad ? `${bad} FAILED` : 'progression: all green');
process.exit(bad ? 1 : 0);
