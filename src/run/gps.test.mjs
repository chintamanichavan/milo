import { Tracker } from './gps.ts';
let bad = 0;
const t = (name, ok, got = '') => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`, ok ? '' : got);
};
const within = (name, got, want, by) => t(name, Math.abs(got - want) <= by, `got ${got}, want ${want} ± ${by}`);

const LAT = 41.88;
const M_LAT = 111_194.9;
const M_LON = M_LAT * Math.cos((LAT * Math.PI) / 180);
/** x and y in metres, at a second */
const fix = (x, y, sec) => ({ lat: LAT + y / M_LAT, lon: -87.63 + x / M_LON, t: 1_800_000_000_000 + sec * 1000 });

/** the same random numbers every time */
function dice() {
  let seed = 7;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  return () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
}
/** slow GPS drift of about `sd` metres, a point a second */
function drift(n, sd) {
  const g = dice();
  const k = Math.sqrt(1 - 0.99 ** 2) * sd;
  let [x, y] = [g() * sd, g() * sd];
  return Array.from({ length: n }, () => {
    [x, y] = [0.99 * x + k * g(), 0.99 * y + k * g()];
    return [x + g() * 0.05 * sd, y + g() * 0.05 * sd];
  });
}
/** metres tracked along path(sec), with noise */
function follow(path, n, sd) {
  const tr = new Tracker();
  tr.go();
  drift(n, sd).forEach(([dx, dy], s) => {
    const [x, y] = path(s);
    tr.add(fix(x + dx, y + dy, s), 1.5 * sd);
  });
  return tr.distanceKm * 1000;
}
const still = () => [0, 0];
const run = (s) => [2.6 * s, 0];
const loop = (s) => [64 * Math.cos((2.6 * s) / 64), 64 * Math.sin((2.6 * s) / 64)];
for (const [sky, sd] of [['open sky', 3], ['trees', 6], ['city', 10]]) {
  within(`standing still, ${sky}`, follow(still, 300, sd), 0, 60);
  within(`a straight run, ${sky}`, follow(run, 1200, sd), 2.6 * 1199, 2.6 * 1199 * 0.02);
  within(`laps of a track, ${sky}`, follow(loop, 1200, sd), 2.6 * 1199, 2.6 * 1199 * 0.03);
}

const clean = (tr, from, to, x0 = 0) => {
  for (let s = from; s <= to; s++) tr.add(fix(x0 + 3 * (s - from), 0, s), 5);
};
let tr = new Tracker();
clean(tr, 0, 60);
t('nothing counts before the run starts', tr.distanceKm === 0, tr.distanceKm);
tr.go();
clean(tr, 61, 161);
within('then it does', tr.distanceKm * 1000, 300, 12);
tr.pause();
clean(tr, 162, 262, 300);
within('nothing counts while paused', tr.distanceKm * 1000, 300, 12);
tr.go();
clean(tr, 263, 363, 900);
within('nor the way to where it resumed', tr.distanceKm * 1000, 600, 24);

tr = new Tracker();
tr.go();
clean(tr, 0, 50);
tr.add(fix(150, 140, 51), 5);
tr.add(fix(400, 0, 52), 90);
t('an unsure fix says the signal is weak', tr.weak === true);
for (let s = 53; s <= 100; s++) tr.add(fix(3 * s, 0, s), 5);
within('a leap and an unsure fix add nothing', tr.distanceKm * 1000, 300, 12);

tr = new Tracker();
tr.go();
tr.add(fix(5000, 0, 0), 5);
for (let s = 1; s <= 101; s++) tr.add(fix(3 * s, 0, s), 5);
within('a wrong first fix is let go', tr.distanceKm * 1000, 300, 25);

tr = new Tracker();
tr.go();
clean(tr, 0, 50);
for (let s = 170; s <= 200; s++) tr.add(fix(3 * s, 0, s), 5);
within('a gap with the phone locked is bridged', tr.distanceKm * 1000, 600, 12);

tr = new Tracker();
tr.go();
for (let s = 0; s <= 600; s++) {
  const running = Math.floor(s / 60) % 2 === 1;
  tr.setKind(running ? 'run' : 'walk', 0);
  if (s) tr.tickSeconds(1);
  // 60 s walking at 1.4 m/s, then 60 s running at 2.8
  const x = Math.floor(s / 120) * 252 + (s % 120 < 60 ? (s % 120) * 1.4 : 84 + ((s % 120) - 60) * 2.8);
  tr.add(fix(x, 0, s), 6);
}
within('run and walk distance are split', tr.runKm * 1000, 840, 45);
within('and add up', (tr.runKm + tr.walkKm) * 1000, tr.distanceKm * 1000, 0.01);

const back = new Tracker();
back.restore(JSON.parse(JSON.stringify(tr.state())));
back.go();
const before = back.distanceKm;
for (let s = 605; s <= 660; s++) back.add(fix(1260 + 3 * (s - 600), 0, s), 6);
within('a reload carries on from the last point', (back.distanceKm - before) * 1000, 180, 14);
for (let s = 661; s <= 720; s++) back.add(fix(1440, 0, s), 6);
t('standing still shows no pace', back.lastSpeedKmh === 0, back.lastSpeedKmh);

console.log(bad ? `${bad} FAILED` : 'gps: all green');
process.exit(bad ? 1 : 0);
