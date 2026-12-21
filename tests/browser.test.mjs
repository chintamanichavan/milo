// Drives the built app in Chromium. Builds into a temporary folder, never dist/, because dist/ is live.
// SITE=/path/to/build tests a build that already exists.
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, cpSync, createReadStream, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

const dir = mkdtempSync(join(tmpdir(), 'milo-test-'));
const site = join(dir, 'site');
if (process.env.SITE) cpSync(process.env.SITE, site, { recursive: true });
else execFileSync('npx', ['vite', 'build', '--outDir', site, '--logLevel', 'error'], { stdio: 'inherit' });

// the real notes server, on a free port, with an empty database
const brainBin = process.env.BRAIN ?? join(dir, 'brain');
if (!process.env.BRAIN) execFileSync('go', ['build', '-o', brainBin, '.'], { cwd: 'server', stdio: 'inherit' });
const brainPort = await new Promise((ok) => {
  const probe = createServer().listen(0, '127.0.0.1', () => {
    const { port } = probe.address();
    probe.close(() => ok(port));
  });
});
const brainData = join(dir, 'data');
const startBrain = async () => {
  const child = spawn(brainBin, ['-addr', `127.0.0.1:${brainPort}`, '-data', brainData], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`http://127.0.0.1:${brainPort}/api/brain/health`).then((r) => r.ok, () => false)) return child;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('the notes server did not start');
};
let brain = await startBrain();

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json',
};
const server = createServer((req, res) => {
  if (req.url.startsWith('/api/')) {
    const { method, headers } = req;
    const up = request({ port: brainPort, host: '127.0.0.1', path: req.url, method, headers }, (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
    });
    up.on('error', () => res.writeHead(502).end());
    return void req.pipe(up);
  }
  const path = normalize(new URL(req.url, 'http://x').pathname);
  const file = join(site, path === '/' ? 'index.html' : path);
  if (!existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
  createReadStream(file).pipe(res);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${server.address().port}/?test=1`;
const browser = await chromium.launch();

let bad = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`, ok ? '' : `\n  got ${JSON.stringify(got)}\n want ${JSON.stringify(want)}`);
};

/** a fresh phone: its own storage, with the service worker off unless the test is about it */
async function phone(serviceWorkers = 'block') {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(url);
  await page.waitForSelector('.today');
  return page;
}
async function test(name, body, serviceWorkers) {
  const page = await phone(serviceWorkers);
  try {
    await body(page);
  } catch (err) {
    bad++;
    console.log(`FAIL ${name}\n  ${err.message.split('\n')[0]}`);
  }
  await page.context().close();
}
const go = async (page, hash) => {
  await page.evaluate((h) => (location.hash = h), hash);
  await page.waitForTimeout(400);
};
const stored = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), key);
const lift = (page) => stored(page, 'c25k.lift.v1');
const runs = async (page) => (await stored(page, 'c25k.v1'))?.completedRuns ?? [];
const text = (page, sel) => page.$eval(sel, (e) => e.textContent.trim());
const seconds = async (page) => {
  const [m, s] = (await text(page, '#elapsed')).split(':').map(Number);
  return m * 60 + s;
};
/** past the 3-2-1 and then `sec` into the run */
async function running(page, sec = 0) {
  await go(page, '#/run/c25k/1/1');
  await page.waitForSelector('#stage[data-phase=run]');
  if (sec) await page.evaluate((s) => window.__c25k.tick(s), sec);
  await page.waitForTimeout(300);
}

/* ---------- 1. a run survives ---------- */

await test('a new build', async (page) => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller || navigator.serviceWorker.getRegistration().then((r) => r.active));
  await page.reload(); // controlled from here on, like any launch after the first
  await page.waitForSelector('.today');
  await running(page, 120);
  await page.evaluate(() => (window.__same = true));
  appendFileSync(join(site, 'sw.js'), '\n// a new build');
  t('check for updates finds the new build', await page.evaluate(() => window.__miloUpdate.check()), 'ready');
  await page.waitForTimeout(2500);
  t('a new build does not reload a run', await page.evaluate(() => window.__same === true), true);
  await page.click('#end');
  await page.waitForSelector('.done');
  t('or the finish screen', await page.evaluate(() => window.__same === true), true);
  await Promise.all([page.waitForEvent('load'), go(page, '#/')]);
  t('it reloads once the run is put away', await page.evaluate(() => window.__same), undefined);
  t('and the run was kept', (await runs(page)).length, 1);
}, 'allow');

await test('a quick reload', async (page) => {
  await running(page);
  await page.waitForTimeout(1500);
  const before = await seconds(page);
  await page.reload();
  await page.waitForSelector('#stage[data-phase=run]');
  const after = await seconds(page);
  t('a quick reload carries on', after >= before && after < before + 6, true);
  t('and is not paused', await page.$eval('#stage', (e) => e.classList.contains('paused')), false);
});

await test('a long absence', async (page) => {
  await running(page, 600);
  await go(page, '#/lift');
  await page.evaluate(() => {
    const live = JSON.parse(localStorage.getItem('c25k.live.v1'));
    for (const k of ['startedAt', 'seenAt']) live[k] -= 3 * 3600_000;
    localStorage.setItem('c25k.live.v1', JSON.stringify(live));
  });
  await go(page, '#/');
  t('Today offers the run back', await page.$$eval('#resume', (x) => x.length), 1);
  await page.click('#resume');
  await page.waitForSelector('#stage.paused');
  const at = await seconds(page);
  t('hours away count as a pause', at >= 600 && at < 606, true);
  t('and nothing was logged', (await runs(page)).length, 0);
  await page.click('#count');
  await page.waitForTimeout(1300);
  t('a tap resumes it', (await seconds(page)) > at, true);
  await page.click('#end');
  await page.waitForSelector('.done');
  t('ending clears it', [await stored(page, 'c25k.live.v1'), (await runs(page)).length], [null, 1]);
});

await test('discard', async (page) => {
  await running(page);
  await go(page, '#/');
  await page.click('#dropLive');
  t('a run can be discarded', [await stored(page, 'c25k.live.v1'), (await runs(page)).length], [null, 0]);
  t('and START comes back', await page.$$eval('#start', (x) => x.length), 1);
});

await test('false start', async (page) => {
  const end = async () => {
    await page.click('#end');
    await page.waitForSelector('#start');
    return [(await runs(page)).length, await stored(page, 'c25k.live.v1')];
  };
  await go(page, '#/run/c25k/1/1');
  t('ending in the 3-2-1 logs nothing', await end(), [0, null]);
  await running(page, 30);
  t('nor does ending inside a minute', await end(), [0, null]);
  await go(page, '#/week');
  t('and Workout is not ticked', await page.getAttribute('.wk-tick[data-sys=workout]', 'aria-pressed'), 'false');
  await running(page, 65);
  await page.click('#end');
  await page.waitForSelector('.done');
  t('a minute or more still counts', (await runs(page)).length, 1);
});

/* ---------- runs added by hand ---------- */

await test('by hand', async (page) => {
  const done = (...list) => page.evaluate((list) => {
    const completedRuns = list.map(([week, run, manual]) => ({ week, run, date: new Date().toISOString(), durationSec: 1834, ...(manual ? { manual } : {}) }));
    localStorage.setItem('c25k.v1', JSON.stringify({ completedRuns, flags: { roadOffered: true } }));
  }, list);
  const next = async () => {
    await go(page, '#/run/history');
    await go(page, '#/');
    return (await text(page, '.hero h1')).replace(/\s+/g, ' ');
  };
  const add = async (week, run, minutes) => {
    await go(page, '#/run/plans');
    await go(page, '#/run/history');
    await page.click('#addRun');
    await page.fill('#aWeek', week);
    await page.fill('#aRun', run);
    await page.fill('#aMin', minutes);
    await page.click('#aSave');
    await page.waitForTimeout(400);
    const open = await page.$('#aWrong');
    const said = open ? await text(page, '#aWrong') : '';
    if (open) await page.click('[data-close]');
    await page.waitForTimeout(300);
    return said;
  };
  await done([5, 1], [5, 2]);
  await add('3', '1', '30');
  t('an old run does not move you back', await next(), 'Week 5 · Run 3 of 3');
  t('but it is logged', (await runs(page)).length, 3);
  await add('5', '3', '30');
  t('the run you are due moves you on', await next(), 'Week 6 · Run 1 of 3');
  await done([5, 2], [4, 1]);
  t('repeating a week still goes back', await next(), 'Week 4 · Run 2 of 3');
  await done([9, 3], [2, 1, true]);
  t('a finished plan stays finished', await next(), 'Couch to 5K · done');
  await done([2, 1, true]);
  t('a first run by hand sets your place', await next(), 'Week 2 · Run 2 of 3');
  await done([5, 2]);
  t('bad entries say what is wrong', [
    await add('1', '1', '0'), await add('1', '1', 'x'), await add('0', '1', '30'), await add('10', '1', '30'),
    await add('1', '4', '30'), await add('1.5', '1', '30'),
  ], ['Minutes is 1 to 600.', 'Minutes is 1 to 600.', 'Week is 1 to 9.', 'Week is 1 to 9.', 'Run is 1 to 3.', 'Week is 1 to 9.']);
  t('and log nothing', (await runs(page)).length, 1);
  const edit = async (fill) => {
    await go(page, '#/run/plans');
    await go(page, '#/run/history');
    await page.click('[data-run]');
    await fill();
    await page.click('#hSave');
    await page.waitForTimeout(400);
    const [r] = await runs(page);
    return [r.durationSec, r.note];
  };
  t('a note keeps the seconds', await edit(() => page.fill('#hNote', 'windy')), [1834, 'windy']);
  t('zero minutes changes nothing', await edit(() => page.fill('#hMin', '0')), [1834, 'windy']);
  t('a real change is kept', await edit(() => page.fill('#hMin', '25')), [1500, 'windy']);
});

/* ---------- GPS ---------- */

await test('gps', async (page) => {
  const context = page.context();
  await context.grantPermissions(['geolocation']);
  const at = (x, accuracy = 5) => context.setGeolocation({ latitude: 41.88, longitude: -87.63 + x / 82_790, accuracy });
  const walk = async (from, to, step = 8) => {
    for (let x = from; x <= to; x += step) {
      await at(x);
      await page.waitForTimeout(250);
    }
  };
  // Date is sped up so a step every quarter second is a believable speed
  await page.evaluate(() => {
    localStorage.setItem('c25k.v1', JSON.stringify({ completedRuns: [], settings: { gps: true, units: 'km' } }));
  });
  await at(0);
  const km = async () => parseFloat(await text(page, '#dist'));
  await running(page);
  await page.evaluate(() => { const real = Date.now; const t0 = real(); Date.now = () => t0 + (real() - t0) * 5; });
  await walk(0, 200);
  const moved = await km();
  t('a run counts distance', moved >= 0.16 && moved <= 0.22, true);
  await page.focus('#stage');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#stage.paused');
  await walk(208, 400);
  t('a pause counts none', await km(), moved);
  await page.keyboard.press('Enter');
  await walk(408, 500);
  const after = await km();
  t('resuming counts on, without the part walked paused', after > moved && after <= moved + 0.11, true);
  await at(520, 90);
  await page.waitForTimeout(400);
  t('a poor fix says so', (await text(page, '#dist')).endsWith('weak signal'), true);
});

/* ---------- 2. the cool-down ---------- */

await test('cool-down', async (page) => {
  await running(page, 26 * 60);
  await page.click('#hint .tap');
  await page.waitForTimeout(400);
  t('stretches open over the run', await page.$$eval('.sheet .moves li', (x) => x.length), 6);
  t('the run is still there', await page.evaluate(() => location.hash), '#/run/c25k/1/1');
  t('and still counting', (await seconds(page)) >= 26 * 60, true);
});

/* ---------- 3. an open session keeps its hands off ---------- */

await test('gyms', async (page) => {
  await go(page, '#/lift/session/');
  await go(page, '#/lift/settings');
  await page.click('#gymAdd');
  await go(page, '#/lift');
  t('a gym added from a session stays', (await lift(page)).settings.gyms.length, 2);
});

await test('import', async (page) => {
  const backup = join(dir, 'backup.json');
  const session = { date: '2026-01-01T00:00:00Z', routineId: 'a', entries: [], durationSec: 9 };
  writeFileSync(backup, JSON.stringify({ run: { completedRuns: [] }, lift: { sessions: [session] } }));
  await go(page, '#/lift/session/');
  await go(page, '#/run/settings');
  await page.setInputFiles('#import', backup);
  await page.waitForTimeout(300);
  await go(page, '#/lift');
  t('an imported backup stays', (await lift(page)).sessions.length, 1);
});

await test('swap', async (page) => {
  await go(page, '#/lift/session/');
  await page.click('[data-swap]');
  await page.click('label:has(#forever)');
  await page.click('[data-alt]');
  await page.waitForTimeout(300);
  const l = await lift(page);
  t('a kept swap reaches the routine', l.routines[0].items[0].exerciseId, l.active.entries[0].exerciseId);
  t('and is a different exercise', l.routines[0].items[0].exerciseId === 'squat', false);
});

await test('rest', async (page) => {
  await go(page, '#/lift/session/');
  await page.fill('.set .w', '100');
  await page.fill('.set .r', '8');
  await page.click('.set .tick');
  await page.click('#plus');
  await go(page, '#/lift');
  t('+30s of rest is remembered', (await lift(page)).rest.squat, 120);
});

/* ---------- deloads ---------- */

/** one finished session of routine 0: squat at 200, three sets of `reps` */
const squatted = (page, reps) => page.evaluate((reps) => {
  const l = JSON.parse(localStorage.getItem('c25k.lift.v1'));
  l.active = null;
  l.routines[0].items = [{ exerciseId: 'squat', sets: 3, low: 8, high: 12 }];
  const sets = [1, 2, 3].map(() => ({ weightLb: 200, reps, done: true, type: 'n' }));
  l.sessions = [{ date: '2026-01-01T00:00:00Z', routineId: l.routines[0].id, durationSec: 9, entries: [{ exerciseId: 'squat', sets }] }];
  localStorage.setItem('c25k.lift.v1', JSON.stringify(l));
}, reps);
const shape = async (page) => (await lift(page)).active.entries[0].sets.map((s) => s.weightLb);
const openSession = async (page) => {
  await go(page, '#/lift');
  await go(page, `#/lift/session/${(await lift(page)).routines[0].id}`);
};
const finishSets = async (page) => {
  for (const row of await page.$$('.set')) {
    await (await row.$('.r')).fill('10');
    await (await row.$('.tick')).click();
  }
  await page.click('#finish');
  await page.waitForSelector('.done.sealed');
};
const flipDeload = async (page) => {
  await go(page, '#/lift/settings');
  await page.click('label:has(#deload)');
};

for (const [reps, next] of [[10, 200], [12, 210]])
  await test('deload', async (page) => {
    await go(page, '#/lift/session/');
    await squatted(page, reps);
    await page.reload();
    await flipDeload(page);
    await openSession(page);
    t('a deload is lighter with a set fewer', await shape(page), [170, 170]);
    const squat = await text(page, 'a.ex-name');
    await finishSets(page);
    const l = await lift(page);
    t('it is marked, and the switch is off', [l.sessions[1].deload, l.settings.deloadNext], [true, false]);
    t('it says where the weight goes next', await text(page, '.changes:not(.prs)'), `${squat}: 170 lb → ${next} lb next time`);
    await openSession(page);
    t('the next session is back to full weight and sets', await shape(page), [next, next, next]);
    await finishSets(page);
    t('a normal session is not marked', (await lift(page)).sessions[2].deload, undefined);
  });

await test('deload switch', async (page) => {
  await go(page, '#/lift/session/');
  await squatted(page, 10);
  await page.reload();
  await openSession(page);
  await flipDeload(page);
  await openSession(page);
  t('flipping the switch reaches a session with nothing logged', await shape(page), [170, 170]);
  await flipDeload(page);
  await openSession(page);
  t('and flipping it back does too', await shape(page), [200, 200, 200]);
  await page.fill('.set .r', '10');
  await page.click('.set .tick');
  await flipDeload(page);
  await openSession(page);
  t('a session under way stays as it was', await shape(page), [200, 200, 200]);
  await page.click('#finish');
  await page.waitForSelector('.done.sealed');
  t('and leaves the switch for the next one', (await lift(page)).settings.deloadNext, true);
});

/* ---------- empty sessions ---------- */

await test('empty lift', async (page) => {
  await go(page, '#/lift/session/');
  await page.fill('.set .r', '8');
  await page.click('#finish');
  await page.click('.sheet .big');
  await page.waitForTimeout(400);
  t('keep going keeps what was typed', [await page.inputValue('.set .r'), (await lift(page)).sessions.length], ['8', 0]);
  await page.click('#finish');
  await page.click('#discard');
  await page.waitForSelector('#start');
  t('discard logs nothing and clears the session', [(await lift(page)).sessions.length, (await lift(page)).active], [0, null]);
  await go(page, '#/week');
  t('and Workout is not ticked by it', await page.getAttribute('.wk-tick[data-sys=workout]', 'aria-pressed'), 'false');
  await go(page, '#/lift/session/');
  await page.fill('.set .r', '8');
  await page.click('.set .tick');
  await page.click('#finish');
  await page.waitForSelector('.done.sealed');
  await go(page, '#/week');
  t('one ticked set is a session', await page.getAttribute('.wk-tick[data-sys=workout]', 'aria-pressed'), 'true');
});

/* ---------- routines that change under a session ---------- */

/** edits the stored lift state with a function of it, then reloads */
const change = async (page, edit) => {
  await page.evaluate((src) => {
    const l = JSON.parse(localStorage.getItem('c25k.lift.v1'));
    new Function('l', src)(l);
    localStorage.setItem('c25k.lift.v1', JSON.stringify(l));
  }, edit);
  await page.reload();
  await page.waitForTimeout(400);
};
const past = `l.sessions = [{ date: '2026-01-01T00:00:00Z', routineId: l.routines[0].id, durationSec: 9, entries: l.routines[0].items.map((i) => ({ exerciseId: i.exerciseId, sets: [{ weightLb: 50, reps: 8, done: true, type: 'n' }] })) }];`;

await test('no routines', async (page) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await go(page, '#/lift/session/');
  await change(page, `${past} l.routines = []; l.active = null;`);
  await go(page, '#/lift');
  t('Lift opens with no routines', await text(page, '.hero h1'), 'No routines · yet');
  t('and does not name an old session after another routine', (await text(page, 'details.day summary span')).endsWith('Workout'), true);
  await page.click('.hero .big');
  await page.waitForSelector('#newRoutine');
  await go(page, '#/lift/history');
  await go(page, '#/lift/session/');
  t('a session with nothing to start from goes to Routines', await page.evaluate(() => location.hash), '#/lift/routines');
  await page.click('#newRoutine');
  await page.waitForTimeout(400);
  await go(page, '#/lift');
  t('a new routine brings START back', await text(page, '#start'), 'START');
  t('nothing threw', errors, []);
});

// with and without the plan the session now carries: the second is one begun on the old version
for (const [label, forget] of [['session', ''], ['old session', 'delete l.active.plan; delete l.active.name;']])
  await test(`shortened ${label}`, async (page) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await go(page, '#/lift/session/');
    await change(page, past);
    await page.waitForSelector('.set');
    const entries = (await lift(page)).active.entries.map((e) => e.exerciseId);
    await change(page, `${forget} l.routines[0].items.shift(); l.routines[0].items.pop();`);
    await page.waitForSelector('.set');
    t(`a shortened routine leaves the ${label} as it was`, (await lift(page)).active.entries.map((e) => e.exerciseId), entries);
    await page.click('[data-open="' + (entries.length - 1) + '"]');
    await page.fill('.set .r', '8');
    await page.click('.set .tick');
    await page.click('#finish');
    await page.waitForSelector('.done.sealed');
    t('it finishes once', (await lift(page)).sessions.length, 2);
    t('and nothing threw', errors, []);
  });

await test('deleted', async (page) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await go(page, '#/lift/session/');
  await page.fill('.set .r', '8');
  await page.click('.set .tick');
  const named = (await lift(page)).routines[0].name;
  await change(page, 'l.routines = [];');
  await go(page, '#/lift');
  t('a deleted routine keeps its session and name', [await text(page, '#start'), (await text(page, '.hero h1')).startsWith(named)], ['CONTINUE', true]);
  await page.click('#start');
  await page.click('#finish');
  await page.waitForSelector('.done.sealed');
  await go(page, '#/lift/history');
  t('history keeps the name too', (await page.$$eval('tr[data-session] td', (x) => x.map((e) => e.textContent)))[1], named);
  t('and nothing threw', errors, []);
});

await test('reordered', async (page) => {
  await go(page, '#/lift/session/');
  await change(page, 'l.routines[0].items.reverse();');
  await page.waitForSelector('.set');
  await page.click('[data-swap]');
  await page.click('label:has(#forever)');
  await page.click('[data-alt]');
  await page.waitForTimeout(300);
  const l = await lift(page);
  t('a kept swap finds its exercise in a reordered routine', l.routines[0].items.at(-1).exerciseId, l.active.entries[0].exerciseId);
});

/* ---------- default rest ---------- */

await test('default rest', async (page) => {
  const set = async (value) => {
    await go(page, '#/lift/settings');
    await page.fill('#rest', value);
    await page.press('#rest', 'Tab');
    await page.waitForTimeout(200);
  };
  /** what the timer starts at for the open exercise */
  const timer = async () => {
    await go(page, '#/lift/session/');
    await page.fill('.set:not(.done) .r', '8');
    await page.click('.set:not(.done) .tick');
    await page.waitForTimeout(250);
    const [m, s] = (await text(page, '#restClock')).split(':').map(Number);
    return m * 60 + s;
  };
  const near = (got, want) => got <= want && got >= want - 2;
  await set('150');
  await go(page, '#/lift');
  t('the board shows the default rest', (await text(page, '.hero')).includes('150s rest'), true);
  t('the timer uses it', near(await timer(), 150), true);
  await set('nonsense');
  t('nonsense is refused', [(await lift(page)).settings.restSec, await page.inputValue('#rest')], [150, '150']);
  await set('0');
  t('so is zero', (await lift(page)).settings.restSec, 150);

  const routine = (await lift(page)).routines[0].id;
  const edit = async (value) => {
    await go(page, '#/lift/routines');
    await go(page, `#/lift/routine/${routine}`);
    await page.click('[data-edit="0"]');
    if (value !== undefined) await page.fill('#eRest', value);
    await page.click('#eSave');
    await page.waitForTimeout(400);
    return (await lift(page)).routines[0].items[0].restSec;
  };
  t('editing an exercise does not pin the default', await edit(), undefined);
  t('its own rest is kept', await edit('45'), 45);
  await change(page, 'l.active = null; l.sessions = [];');
  t('and wins over the default', near(await timer(), 45), true);
  t('clearing it goes back to the default', await edit(''), undefined);
  await change(page, "l.active = null; l.rest = { squat: 200 };");
  t('+30s remembered for an exercise still wins', near(await timer(), 200), true);
  await change(page, 'l.active = null; l.rest = {}; l.settings.restSec = null;');
  t('a broken stored value falls back to 90', near(await timer(), 90), true);
});

/* ---------- water ---------- */

await test('water', async (page) => {
  await page.evaluate(() => {
    const sips = [];
    const goals = {};
    const noon = new Date().setHours(12, 0, 0, 0);
    for (let d = 1; d <= 365; d++) {
      const day = new Date(noon);
      day.setDate(day.getDate() - d);
      goals[day.toLocaleDateString('en-CA')] = 80;
      for (let i = 0; i < 8; i++) sips.push({ id: `${d}-${i}`, at: +day + i * 6e5, made: +day + i, drinkId: 'water', oz: 12 });
    }
    localStorage.setItem('c25k.water.v1', JSON.stringify({ sips, goals, migrated: true }));
  });
  await page.reload();
  await go(page, '#/water');
  const ms = await page.evaluate(() => {
    const from = performance.now();
    document.querySelector('[data-drink]').click();
    return performance.now() - from;
  });
  t(`a tap after a year is quick (${Math.round(ms)} ms)`, ms < 400, true);
  const water = await stored(page, 'c25k.water.v1');
  t('the drink is logged', water.sips.length, 365 * 8 + 1);
  t('and a year of meeting the goal is noticed', [!!water.earned['streak-30'], !!water.earned['pet-elephant']], [true, true]);
});

/* ---------- the week ---------- */

await test('last fix', async () => {
  const context = await browser.newContext({ timezoneId: 'America/Chicago', serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2027-03-17T18:00:00Z'));
  await page.goto(url);
  await page.evaluate(() => localStorage.setItem('c25k.week.v1', JSON.stringify({ reviews: { '2027-03-08': { slipped: '', fix: 'Sleep by eleven' } } })));
  await go(page, '#/week');
  t("last week's fix survives the clock change", (await text(page, '.hero')).includes('Sleep by eleven'), true);
  await context.close();
});

/* ---------- progression ---------- */

await test('progression', async (page) => {
  await go(page, '#/lift/session/');
  await squatted(page, 12);
  await page.evaluate(() => {
    const l = JSON.parse(localStorage.getItem('c25k.lift.v1'));
    const sets = l.sessions[0].entries[0].sets;
    sets.forEach((s, i) => (s.rpe = [7, 8, 9.5][i]));
    sets.push({ weightLb: 150, reps: 6, done: true, type: 'd', rpe: 10 });
    localStorage.setItem('c25k.lift.v1', JSON.stringify(l));
  });
  await page.reload();
  await page.waitForSelector('.set');
  t('a hard last set and a drop set do not block a step', await shape(page), [210, 210, 210]);
});

/* ---------- 4 and 5. typed text ---------- */

const NASTY = `a "quoted" & <img src=x onerror="window.__ran=1">'`;

await test('notes', async (page) => {
  await go(page, '#/lift/session/');
  const note = async (value) => {
    await page.click('[data-note]');
    if (value) await page.fill('#exNote', value);
    await page.click('#noteSave');
    await page.waitForTimeout(400);
  };
  await note('felt "easy" & <quick>');
  await note();
  t('a lift note survives a second save', (await lift(page)).active.entries[0].note, 'felt "easy" & <quick>');
  t('and reads as typed', await text(page, '.note-line'), 'felt "easy" & <quick>');
});

await test('shared link', async (page) => {
  const shared = { v: 1, name: NASTY, items: [{ exerciseId: 'nope', name: NASTY, sets: NASTY, low: 8, high: 12, rpe: NASTY }] };
  await go(page, `#/lift/import?d=${Buffer.from(JSON.stringify(shared)).toString('base64url')}`);
  await page.waitForTimeout(500);
  t('a shared link cannot run code', await page.evaluate(() => window.__ran), undefined);
  t('its name reads as written', await text(page, 'h1'), NASTY);
  await page.click('#adopt');
  await page.waitForTimeout(300);
  const added = (await lift(page)).routines.at(-1);
  t('nonsense numbers become defaults', [added.items[0].sets, added.items[0].rpe], [3, undefined]);
});

await test('every page', async (page) => {
  await go(page, '#/lift/session/');
  await page.evaluate((bad) => {
    const key = 'c25k.lift.v1';
    const l = JSON.parse(localStorage.getItem(key));
    l.customs = [{ id: 'mine', name: bad, muscle: bad, also: bad, gear: 'barbell', inc: 5, how: bad }];
    for (const r of l.routines) Object.assign(r, { name: bad, folder: bad }), (r.items[0].exerciseId = 'mine'), (r.items[0].note = bad);
    l.settings.gyms[0].name = bad;
    const sets = [{ weightLb: 100, reps: 8, done: true, type: 'n' }];
    const entries = [{ exerciseId: 'mine', sets, note: bad }];
    const prs = [{ exerciseId: 'mine', kind: 'weight', value: 100 }];
    for (const d of [2, 1, 0])
      l.sessions.push({ date: new Date(Date.now() - d * 864e5).toISOString(), routineId: l.routines[0].id, entries, durationSec: 60, note: bad, prs });
    l.sessions.push({ date: new Date().toISOString(), routineId: bad, entries, durationSec: 60, note: bad });
    l.active.entries[0] = { exerciseId: 'mine', sets: [{ weightLb: 100, reps: 8, done: false, type: 'n' }], note: bad };
    localStorage.setItem(key, JSON.stringify(l));
    const date = new Date().toISOString();
    const run = { week: 1, run: 1, date, durationSec: 60, note: bad, prog: bad };
    const settings = { graduateName: bad };
    localStorage.setItem('c25k.v1', JSON.stringify({ completedRuns: [run], settings, flags: { graduated: true } }));
    const drink = { id: 'd1', name: bad, factor: 1, glyph: 'glass', defaultOz: 8, kind: 'tea & coffee', custom: true };
    const sip = { id: 's1', at: Date.now(), made: Date.now(), drinkId: 'd1', oz: 8, note: bad };
    const water = { customs: [drink], sips: [sip], settings: { panel: ['d1'], quick: 'd1' }, migrated: true };
    localStorage.setItem('c25k.water.v1', JSON.stringify(water));
    const day = new Date().toLocaleDateString('en-CA');
    localStorage.setItem('c25k.week.v1', JSON.stringify({ topics: { [day]: bad } }));
  }, NASTY);
  await page.reload();
  const routine = (await lift(page)).routines[0].id;
  const pages = [
    '#/', '#/run/history', '#/run/plans', '#/run/settings', '#/run/certificate', '#/done',
    '#/lift', '#/lift/library', '#/lift/routines', `#/lift/routine/${routine}`, '#/lift/history', '#/lift/body',
    '#/lift/stats', '#/lift/progress', '#/lift/settings', '#/lift/report', '#/lift/data',
    '#/lift/exercise/mine', '#/lift/exercise/mine/guide', '#/lift/exercise/squat/guide',
    '#/week', '#/week/plan', '#/week/train', '#/week/move', '#/week/day', '#/plate', '#/plate/numbers', '#/plate/prep', '#/plate/fuel', '#/brain', '#/brain/study', '#/brain/find', '#/brain/folder/area/Food', '#/water', '#/water/stats', '#/water/settings', '#/lift/session/',
  ];
  const leaks = [];
  const look = async (where) => {
    await page.waitForTimeout(150);
    const leak = await page.evaluate(() => {
      const hit = window.__ran || document.querySelector('img[src="x"]');
      window.__ran = undefined;
      document.querySelectorAll('img[src="x"]').forEach((e) => e.remove());
      return !!hit;
    });
    if (leak) leaks.push(where);
  };
  // sheets: the thing to tap on the page that opens one
  const sheets = {
    '#/run/history': '[data-run]', '#/lift/history': 'tr[data-session]', '#/lift/routines': null,
    [`#/lift/routine/${routine}`]: '[data-edit], #shareRoutine', '#/water': '[data-sip]', '#/water/settings': '[data-edit]',
    '#/lift/exercise/mine': null, '#/lift/session/': '#gym, [data-swap], [data-note], [data-how]',
  };
  for (const hash of pages) {
    await go(page, hash);
    await look(hash);
    for (const sel of sheets[hash]?.split(', ') ?? []) {
      if (!(await page.$(sel))) {
        leaks.push(`${hash} has no ${sel}`);
        continue;
      }
      await page.evaluate((s) => document.querySelector(s).click(), sel);
      await page.waitForTimeout(300);
      await look(`${hash} ${sel}`);
      await page.evaluate(() => document.querySelectorAll('.sheet-host').forEach((e) => e.remove()));
    }
  }
  await page.evaluate(() => {
    document.querySelector('.set .r').value = '8';
    document.querySelector('.set .tick').click();
    document.querySelector('#finish').click();
  });
  await page.waitForSelector('.done.sealed');
  await look('the logged session');
  t('no page runs typed text', leaks, []);
});

/* ---------- the fat-loss plan ---------- */

await test('a fresh phone has Strength A, B and C', async (page) => {
  await go(page, '#/lift');
  t('Strength A is the first up', await text(page, '.hero h1'), 'Strength A · not yet done');
  await page.click('#start'); // nothing is stored until something happens
  await page.waitForTimeout(400);
  const l = await lift(page);
  t('three routines, no Day A', l.routines.map((r) => r.name), ['Strength A', 'Strength B', 'Strength C']);
  t('a superset is marked', l.routines[0].items.slice(-2).map((i) => i.group), [1, 1]);
});

await test('old lift data moves over safely', async (page) => {
  await page.evaluate(() => {
    const item = (exerciseId) => ({ exerciseId, sets: 3, low: 8, high: 12 });
    const routines = [
      { id: 'a', name: 'Day A', folder: 'Starter', items: [item('squat')] },
      { id: 'b', name: 'Day B', folder: 'Starter', items: [item('ohp')] },
      { id: 'mine', name: 'My own', folder: 'Routines', items: [item('curl')] },
    ];
    const sessions = [{ date: '2026-12-01T00:00:00Z', routineId: 'a', name: 'Day A', entries: [], durationSec: 9 }];
    localStorage.setItem('c25k.lift.v1', JSON.stringify({ routines, sessions }));
  });
  await page.reload();
  await go(page, '#/lift');
  const l = await lift(page);
  t('the plan comes first, then what he had', l.routines.map((r) => r.id), ['str-a', 'str-b', 'str-c', 'a', 'b', 'mine']);
  t('Day A and Day B are in Old', l.routines.filter((r) => r.folder === 'Old').map((r) => r.name), ['Day A', 'Day B']);
  t('his own routine stays where it was', l.routines[5].folder, 'Routines');
  t('history is kept', l.sessions.length, 1);
  t('Strength A is next', await text(page, '.hero h1'), 'Strength A · not yet done');
  t('Old routines are not offered on the board', (await text(page, '.hero')).includes('Day B'), false);
  await page.reload();
  t('and it happens once', (await lift(page)).routines.length, 6);
  await page.evaluate(() => {
    const l = JSON.parse(localStorage.getItem('c25k.lift.v1'));
    for (const routineId of ['str-a', 'str-c'])
      l.sessions.push({ date: '2027-01-04T00:00:00Z', routineId, entries: [], durationSec: 9 });
    localStorage.setItem('c25k.lift.v1', JSON.stringify(l));
  });
  await page.reload();
  await page.waitForSelector('.hero h1');
  t('an optional Strength C does not skip a turn', (await text(page, '.hero h1')).startsWith('Strength B'), true);
});

await test('the week moves to the plan once', async (page) => {
  await page.evaluate(() => {
    const ticks = { '2026-12-14': ['clean', 'cook'] };
    const plan = ['lift', 'run', 'lift', 'run', 'lift', 'run', 'easy'];
    localStorage.setItem('c25k.week.v1', JSON.stringify({ plan, ticks, topics: { '2026-12-14': 'graphs' } }));
  });
  await go(page, '#/week');
  await page.reload();
  const w = await stored(page, 'c25k.week.v1');
  t('the new plan', w.plan, ['lift', 'run', 'lift', 'active', 'sport', 'lift', 'long']);
  t('ticks and topics are kept', [w.ticks, w.topics], [{ '2026-12-14': ['clean', 'cook'] }, { '2026-12-14': 'graphs' }]);
  t('Run follows: Sunday and Tuesday', (await stored(page, 'c25k.v1')).settings.reminder.days, [0, 2]);
  await page.evaluate(() => {
    const week = JSON.parse(localStorage.getItem('c25k.week.v1'));
    week.plan[3] = 'easy';
    localStorage.setItem('c25k.week.v1', JSON.stringify(week));
  });
  await page.reload();
  t('a later change is left alone', (await stored(page, 'c25k.week.v1')).plan[3], 'easy');
  await go(page, '#/week');
  t('five systems on a day with all of them', (await page.$$('.wk-tick')).length >= 3, true);
});

await test('the plan pages open with the plan words', async (page) => {
  await go(page, '#/week/train');
  const train = await text(page, '.week');
  t('Train', ['Ten hard sets a muscle. Easy runs. Sleep.', '20–35 min + 5 min balance', 'Skip it if Friday was hard.', '~7.5 h a week', 'Three signs it is working'].map((x) => train.includes(x)), [true, true, true, true, true]);
  await go(page, '#/week/move');
  const move = await text(page, '.week');
  t('Move', ['Mobile, quick and hard to injure.', 'Couch stretch, 90/90 hips', '≤250', 'Wk 13–14 · Sharpen', 'Ladder drills are footwork practice'].map((x) => move.includes(x)), [true, true, true, true, true]);
  t('sixteen weeks drawn', (await page.$$('.pl-road i')).length, 16);
  await go(page, '#/week/day');
  t('the day has thirteen slots', (await page.$$('.pl-slot')).length, 13);
});

await test('Plate', async (page) => {
  await page.click('#moreTab');
  t('Plate sits behind More', await page.$$eval('.sheet a[href="#/plate"]', (x) => x.length), 1);
  await page.evaluate(() => document.querySelector('.sheet-host').remove());
  await go(page, '#/plate');
  await page.click('[data-t=lunch]');
  await page.click('[data-t=water]');
  const key = await page.evaluate(() => new Date().toLocaleDateString('en-CA'));
  t('ticks are kept', (await stored(page, 'c25k.plate.v1')).days[key], ['lunch', 'water']);
  await page.click('[data-t=lunch]');
  t('and can be undone', (await stored(page, 'c25k.plate.v1')).days[key], ['water']);
  await go(page, '#/plate/numbers');
  await page.click('[data-cm="175"]');
  t('height is kept', (await stored(page, 'c25k.plate.v1')).heightCm, 175);
  await go(page, '#/plate');
  t('and sets the protein', (await text(page, '.hero')).includes('115–140 g'), true);
  await go(page, '#/plate/prep');
  await page.click('[data-p=eggs]');
  const prep = Object.values((await stored(page, 'c25k.plate.v1')).prep);
  t('the prep list', prep, [['eggs']]);
  const body = await text(page, '.week');
  t('prep is whole', ['1 kg boneless chicken breast', 'Protein filter coffee', 'Frozen spinach or okra', 'Cooked chicken and usal keep 3–4 days chilled'].map((x) => body.includes(x)), [true, true, true, true]);
  await go(page, '#/plate/fuel');
  const fuel = await text(page, '.week');
  t('fuel is whole', ['Fibre: from about 15 g to 30 g a day', '600 IU a day', '$270', 'Aldi River North, 30 W. Huron', 'Prices are mostly national listings'].map((x) => fuel.includes(x)), [true, true, true, true, true]);
});

await test('the road after Couch to 5K', async (page) => {
  await page.evaluate(() => {
    const completedRuns = [{ week: 9, run: 3, date: new Date().toISOString(), durationSec: 1800 }];
    localStorage.setItem('c25k.v1', JSON.stringify({ completedRuns }));
  });
  await page.reload();
  await page.waitForSelector('.today');
  t('he lands on the road', (await text(page, '.hero .tag.section')).startsWith('Road to 25 April'), true);
  t('with a race countdown', (await text(page, '.tipcard')).includes('8 am, Ravenswood Run 5K'), true);
  t('and sixteen weeks of boxes', (await page.$$('.grid .col')).length, 16);
  await go(page, '#/run/plans');
  t('the plans page names the road first', (await text(page, '.card.plan b')), 'Road to 25 April');
  t('and gives the phases', (await text(page, '.today')).includes('Wk 9–11 · Finish C25K'), true);
});

await test('weekly rate', async (page) => {
  await page.evaluate(() => {
    const day = (n) => new Date(Date.now() - n * 86_400_000).toLocaleDateString('en-CA');
    const weights = [[10, 180], [9, 180], [8, 180], [3, 179], [2, 179], [1, 179]].map(([n, lb]) => ({ date: day(n), lb }));
    localStorage.setItem('c25k.fuel.v1', JSON.stringify({ weights }));
  });
  await go(page, '#/lift/body');
  t('the average, not the day', (await text(page, '.hero h1')).startsWith('179 lb'), true);
  t('and the rate, calm', (await text(page, '.hero')).includes('-0.6% a week'), true);
  const body = await text(page, '.lift-page');
  t('with the waist goal and the signs', ['goal under 90 cm', 'Signs to ease off', 'See a doctor if low mood stays.'].map((x) => body.includes(x)), [true, true, true]);
});

/* ---------- the second brain ---------- */

const write = async (page, words) => {
  await go(page, '#/brain');
  await page.fill('#thought', words);
  await page.click('#saveThought');
  await page.waitForFunction(() => document.querySelector('#thought').value === '');
};
/** syncs now, and waits until nothing is waiting and the page has heard */
const settle = async (page) => {
  await go(page, '#/run/tips');
  await go(page, '#/brain');
  await page.waitForFunction(() => document.querySelector('#brStatus').textContent.includes('on your computer'));
  await page.waitForTimeout(150);
};
const inbox = (page) => page.$$eval('#inbox .br-row b', (x) => x.map((e) => e.textContent));
const noteOf = async (page, words) => {
  await go(page, '#/brain/find');
  await page.fill('#q', words);
  await page.click('#found .br-row a');
  await page.waitForSelector('.br-note');
};

await test('brain: write, file, find', async (page) => {
  await go(page, '#/brain');
  await page.fill('#thought', 'half a thou');
  await page.reload();
  await page.waitForSelector('#thought');
  t('a half-typed thought survives a reload', await page.inputValue('#thought'), 'half a thou');
  await write(page, NASTY);
  await write(page, 'Ship the zebra app\nsee https://example.com/z.');
  t('newest first', (await inbox(page)).slice(0, 2), ['Ship the zebra app', NASTY]);
  await page.click('#inbox .br-row .link');
  await page.fill('#newName', 'Zebra / one');
  await page.click('#newIn [data-bucket=project]');
  await page.waitForFunction(() => document.querySelectorAll('#inbox .br-row').length === 1);
  t('filing takes it out of the inbox', await inbox(page), [NASTY]);
  await go(page, '#/brain/find');
  await page.click('.br-folders a[href*="project"]');
  await page.waitForSelector('#folder .br-row');
  t('a folder with a slash in its name opens', await text(page, 'h1'), 'Zebra / one');
  await page.click('#folder .br-row a');
  await page.waitForSelector('.br-note');
  t('its link opens without the full stop', await page.getAttribute('.br-link', 'href'), 'https://example.com/z');
  await page.fill('#title', 'Zebra launch');
  await page.waitForTimeout(100);
  await go(page, '#/brain/find');
  await page.fill('#q', 'launch zebra');
  await page.waitForSelector('#found .br-row');
  t('found by any words, in any order', await page.$$eval('#found .br-row b', (x) => x.map((e) => e.textContent)), ['Zebra launch']);
  await page.fill('#q', '');
  await page.click('.br-folders a[href*="project"]');
  await page.click('#change');
  await page.click('#where [data-bucket=archive]');
  await page.click('#apply');
  await page.waitForFunction(() => location.hash.includes('/archive/'));
  await page.waitForSelector('#folder .br-row');
  t('a finished project moves to the archive whole', await page.$$eval('#folder .br-row', (x) => x.length), 1);
  t('no typed text ran', await page.evaluate(() => window.__ran === undefined), true);
});

await test('brain: study', async (page) => {
  // a Monday evening, which has a study block
  await page.evaluate(() => localStorage.setItem('test.at', String(new Date('2026-12-14T19:45:00') - Date.now())));
  await page.addInitScript(() => {
    const shift = Number(localStorage.getItem('test.at') ?? 0);
    const Real = Date;
    window.Date = class extends Real {
      constructor(...a) { a.length ? super(...a) : super(Real.now() + shift); }
      static now() { return Real.now() + shift; }
    };
  });
  await page.reload();
  await go(page, '#/week');
  await page.fill('#topic', 'Graphs');
  await page.press('#topic', 'Tab');
  await page.click('.wk-row a[href="#/brain/study"]');
  await page.waitForSelector('#learned');
  t('today\'s topic is filled in', await page.inputValue('#topic'), 'Graphs');
  await page.fill('#learned', 'A tree has no cycles.');
  await page.fill('#unclear', 'Why is BFS shortest?');
  await page.fill('#source', 'CLRS');
  await page.click('#saveStudy');
  await page.waitForSelector('#study .br-row');
  const page1 = await text(page, '#study');
  t('it lists the topic and the open question', ['Why is BFS shortest?', '1 study note'].map((x) => page1.includes(x)), [true, true]);
  t('the book stays for the next note', [await page.inputValue('#source'), await page.inputValue('#learned')], ['CLRS', '']);
  t('Study is ticked on the week', (await stored(page, 'c25k.week.v1')).ticks['2026-12-14'], ['study']);
  await page.click('#study .br-row a');
  await page.waitForSelector('.br-note');
  await page.fill('#unclear', '');
  await page.waitForTimeout(100);
  await go(page, '#/brain/study');
  await page.waitForSelector('#study .br-row');
  t('a question that is clear now is gone', (await text(page, '#study')).includes('Still unclear'), false);
});

await test('brain: two devices', async (page) => {
  const other = await phone();
  await go(page, '#/brain');
  await page.context().setOffline(true);
  await page.fill('#thought', 'written on the train');
  await page.click('#saveThought');
  await page.waitForFunction(() => document.querySelector('#brStatus').textContent.includes('waiting'));
  t('offline, it is kept and says so', (await inbox(page))[0], 'written on the train');
  await page.context().setOffline(false);
  await settle(page);
  await settle(other);
  t('the other device gets it', (await inbox(other)).includes('written on the train'), true);

  await noteOf(page, 'train');
  await noteOf(other, 'train');
  await page.context().setOffline(true);
  await page.fill('#text', 'train, from the phone');
  await other.fill('#text', 'train, from the laptop');
  await settle(other);
  await page.context().setOffline(false);
  await settle(page);
  await settle(other);
  for (const [who, p] of [['phone', page], ['laptop', other]]) {
    await go(p, '#/brain/find');
    await p.fill('#q', 'train');
    await p.waitForTimeout(200);
    const found = await p.$$eval('#found .br-row', (x) => x.map((e) => e.textContent));
    t(`two edits at once are both on the ${who}`, [found.length, found.some((x) => x.includes('from the laptop')), found.some((x) => x.includes('from the phone'))], [2, true, true]);
  }

  // open on both: one types, the other sees it
  await noteOf(page, 'laptop');
  await noteOf(other, 'laptop');
  await page.fill('#text', 'train, agreed');
  await page.waitForTimeout(2200);
  await other.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await other.waitForFunction(() => document.querySelector('#text')?.value === 'train, agreed');
  t('an open note shows the other device\'s edit', await other.inputValue('#text'), 'train, agreed');

  await page.click('#delete');
  await page.click('#delete');
  await page.waitForFunction(() => !document.querySelector('.br-note'));
  await settle(page);
  await settle(other);
  t('a deleted note goes from both', (await inbox(other)).includes('train, agreed'), false);
  await other.context().close();
});

await test('brain: photos, and a lost database', async (page) => {
  const png = await page.screenshot();
  await go(page, '#/brain');
  await page.fill('#thought', 'whiteboard');
  await page.setInputFiles('#pick', { name: 'a.png', mimeType: 'image/png', buffer: png });
  await page.waitForFunction(() => document.querySelector('#inbox .br-thumb')?.naturalWidth > 0);
  t('a photo is saved with its words', (await inbox(page))[0], 'whiteboard');
  await settle(page);
  const seen = async () => {
    const other = await phone();
    await settle(other);
    await noteOf(other, 'whiteboard');
    await other.waitForFunction(() => document.querySelector('.br-photo')?.naturalWidth > 0);
    await other.context().close();
    return true;
  };
  t('the other device sees the photo', await seen(), true);

  brain.kill();
  await new Promise((ok) => brain.once('exit', ok));
  rmSync(brainData, { recursive: true });
  brain = await startBrain();
  await settle(page);
  t('an empty computer is filled again from the phone', await seen(), true);
});

/* ---------- the Health tab is gone ---------- */

await test('health', async (page) => {
  await page.evaluate(() => localStorage.setItem('c25k.nav.v1', JSON.stringify({ order: ['health', 'run', 'lift', 'week', 'water'] })));
  await page.reload();
  await page.waitForSelector('.today');
  t('a saved bar with Health in it still works', await page.$$eval('.bar-phone a', (x) => x.map((e) => e.dataset.tab)), ['run', 'lift', 'week', 'brain']);
  await page.click('#moreTab');
  t('More has no Health', await page.$$eval('.sheet a[href*=health]', (x) => x.length), 0);
  await page.evaluate(() => document.querySelector('.sheet-host').remove());
  await go(page, '#/health');
  t('an old Health link opens Run', await page.$$eval('#start', (x) => x.length), 1);
});

await browser.close();
server.close();
brain.kill();
rmSync(dir, { recursive: true });
console.log(bad ? `${bad} FAILED` : 'browser: all green');
process.exit(bad ? 1 : 0);
