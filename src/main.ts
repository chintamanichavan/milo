import { registerSW } from 'virtual:pwa-register';
import './style.css';
import { advance } from './clock';
import { applyTheme } from './run/theme';
import { mountNav, setActiveTab, type Tab } from './ui/nav';

const app = document.getElementById('app')!;
let cleanup: () => void = () => {};
let token = 0;

/** Each tab is its own chunk, fetched the first time you open it. */
const chunks = {
  run: () => import('./run/views/today'),
  runPages: () => import('./run/views/pages'),
  runEngine: () => import('./run/views/run'),
  runDone: () => import('./run/views/done'),
  lift: () => import('./lift/views/today'),
  liftSession: () => import('./lift/views/session'),
  liftExercise: () => import('./lift/views/exercise'),
  liftPages: () => import('./lift/views/pages'),
  week: () => import('./week/views/pages'),
  water: () => import('./water/views/pages'),
  plate: () => import('./plate/views/pages'),
  brain: () => import('./brain/views/pages'),
};

async function route(): Promise<void> {
  const mine = ++token;
  cleanup();
  cleanup = () => {};
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  document.body.dataset.view = [parts[0] || 'today', parts[1]].filter(Boolean).join('-');
  const tab = (parts[0] || 'run') as Tab;
  setActiveTab(['lift', 'week', 'water', 'plate', 'brain'].includes(tab) ? tab : 'run');

  const mount = (next: () => void): void => {
    // a slow chunk must never render over a newer route
    if (mine === token) next();
  };

  const [a, b, c, d] = parts;
  if (a === 'run' && b === 'history') {
    const { runHistoryView } = await chunks.runPages();
    mount(() => (cleanup = runHistoryView(app)));
  } else if (a === 'run' && b === 'tips') {
    const { tipsView } = await chunks.runPages();
    mount(() => (cleanup = tipsView(app)));
  } else if (a === 'run' && b === 'plans') {
    const { plansView } = await chunks.runPages();
    mount(() => (cleanup = plansView(app)));
  } else if (a === 'run' && b === 'settings') {
    const { runSettingsView } = await chunks.runPages();
    mount(() => (cleanup = runSettingsView(app)));
  } else if (a === 'run' && b === 'certificate') {
    const { certificateView } = await chunks.runPages();
    mount(() => (cleanup = certificateView(app)));
  } else if (a === 'run' && b && Number.isNaN(Number(b))) {
    const { runView } = await chunks.runEngine();
    mount(() => (cleanup = runView(app, Number(c) || 1, Number(d) || 1, b)));
  } else if (a === 'run') {
    const { runView } = await chunks.runEngine();
    mount(() => (cleanup = runView(app, Number(b) || 1, Number(c) || 1)));
  } else if (a === 'done') {
    const { doneView } = await chunks.runDone();
    mount(() => (cleanup = doneView(app)));
  } else if (a === 'lift' && b === 'session') {
    const { liftSessionView } = await chunks.liftSession();
    mount(() => (cleanup = liftSessionView(app, c)));
  } else if (a === 'lift' && b === 'exercise' && d === 'guide') {
    const { liftGuideView } = await import('./lift/views/guide');
    mount(() => (cleanup = liftGuideView(app, c)));
  } else if (a === 'lift' && b === 'exercise') {
    const { liftExerciseView } = await chunks.liftExercise();
    mount(() => (cleanup = liftExerciseView(app, c)));
  } else if (a === 'lift' && b?.startsWith('library')) {
    const { libraryView } = await chunks.liftPages();
    mount(() => (cleanup = libraryView(app)));
  } else if (a === 'lift' && b === 'routines') {
    const { routinesView } = await chunks.liftPages();
    mount(() => (cleanup = routinesView(app)));
  } else if (a === 'lift' && b === 'routine') {
    const { routineEditView } = await chunks.liftPages();
    mount(() => (cleanup = routineEditView(app, c)));
  } else if (a === 'lift' && b === 'history') {
    const { liftHistoryView } = await chunks.liftPages();
    mount(() => (cleanup = liftHistoryView(app)));
  } else if (a === 'lift' && b === 'body') {
    const { bodyView } = await chunks.liftPages();
    mount(() => (cleanup = bodyView(app)));
  } else if (a === 'lift' && b?.startsWith('stats')) {
    const { liftStatsView } = await chunks.liftPages();
    mount(() => (cleanup = liftStatsView(app)));
  } else if (a === 'lift' && b === 'progress') {
    const { progressView } = await chunks.liftPages();
    mount(() => (cleanup = progressView(app)));
  } else if (a === 'lift' && b === 'settings') {
    const { liftSettingsView } = await chunks.liftPages();
    mount(() => (cleanup = liftSettingsView(app)));
  } else if (a === 'lift' && b?.startsWith('print')) {
    const { liftPrintView } = await import('./lift/views/guide');
    mount(() => (cleanup = liftPrintView(app)));
  } else if (a === 'lift' && b === 'report') {
    const { liftReportView } = await import('./lift/views/more');
    mount(() => (cleanup = liftReportView(app)));
  } else if (a === 'lift' && b === 'data') {
    const { liftDataView } = await import('./lift/views/more');
    mount(() => (cleanup = liftDataView(app)));
  } else if (a === 'lift' && b?.startsWith('import')) {
    const { liftImportView } = await import('./lift/views/more');
    mount(() => (cleanup = liftImportView(app)));
  } else if (a === 'lift') {
    const { liftTodayView } = await chunks.lift();
    mount(() => (cleanup = liftTodayView(app)));
  } else if (a === 'week' && b === 'plan') {
    const { weekPlanView } = await chunks.week();
    mount(() => weekPlanView(app));
  } else if (a === 'week' && b === 'train') {
    const { weekTrainView } = await import('./week/views/plan');
    mount(() => weekTrainView(app));
  } else if (a === 'week' && b === 'move') {
    const { weekMoveView } = await import('./week/views/plan');
    mount(() => weekMoveView(app));
  } else if (a === 'week' && b === 'day') {
    const { weekDayView } = await import('./week/views/plan');
    mount(() => (cleanup = weekDayView(app)));
  } else if (a === 'week') {
    const { weekView } = await chunks.week();
    mount(() => (cleanup = weekView(app)));
  } else if (a === 'brain' && b === 'study') {
    const { brainStudyView } = await chunks.brain();
    mount(() => (cleanup = brainStudyView(app)));
  } else if (a === 'brain' && b === 'find') {
    const { brainFindView } = await chunks.brain();
    mount(() => (cleanup = brainFindView(app)));
  } else if (a === 'brain' && b === 'folder') {
    const { brainFolderView } = await chunks.brain();
    mount(() => (cleanup = brainFolderView(app, c, d ?? '')));
  } else if (a === 'brain' && b === 'note') {
    const { brainNoteView } = await chunks.brain();
    mount(() => (cleanup = brainNoteView(app, c)));
  } else if (a === 'brain') {
    const { brainInboxView } = await chunks.brain();
    mount(() => (cleanup = brainInboxView(app)));
  } else if (a === 'plate') {
    const { plateView } = await chunks.plate();
    mount(() => (cleanup = plateView(app, b ?? '')));
  } else if (a === 'water' && b === 'stats') {
    const { waterStatsView } = await chunks.water();
    mount(() => waterStatsView(app));
  } else if (a === 'water' && b === 'challenges') {
    const { waterChallengesView } = await chunks.water();
    mount(() => waterChallengesView(app));
  } else if (a === 'water' && b === 'pets') {
    const { waterPetsView } = await chunks.water();
    mount(() => waterPetsView(app));
  } else if (a === 'water' && b === 'settings') {
    const { waterSettingsView } = await chunks.water();
    mount(() => waterSettingsView(app));
  } else if (a === 'water') {
    const { waterTodayView } = await chunks.water();
    mount(() => (cleanup = waterTodayView(app)));
  } else {
    const { todayView } = await chunks.run();
    mount(() => (cleanup = todayView(app)));
  }
  if (mine === token) scrollTo(0, 0);
}

applyTheme();
mountNav();
addEventListener('hashchange', () => void route(), { passive: true });
// a cup poured from the More sheet shows up on the screen underneath it
addEventListener('milo:water', () => {
  const view = document.body.dataset.view ?? '';
  if (view === 'water') void route();
});
void route();

// notes written away from home are sent on whichever tab the app next opens
setTimeout(() => void import('./brain/sync').then((m) => m.sync()), 2000);

// the tab you are about to press is already on its way
document.addEventListener(
  'pointerdown',
  (ev) => {
    const tab = (ev.target as HTMLElement).closest<HTMLAnchorElement>('.navtab[href]');
    if (!tab) return;
    const where = tab.getAttribute('href') ?? '';
    if (where.includes('lift')) void chunks.lift();
    else if (where.includes('week')) void chunks.week();
    else if (where.includes('water')) void chunks.water();
    else if (where.includes('plate')) void chunks.plate();
    else if (where.includes('brain')) void chunks.brain();
    else void chunks.run();
  },
  { passive: true, capture: true },
);

if (new URLSearchParams(location.search).has('test'))
  (window as unknown as { __c25k: unknown }).__c25k = {
    tick: (seconds: number) => advance(seconds * 1000),
    sunAt: (iso: string) => {
      (window as unknown as { __c25kSun?: string }).__c25kSun = iso;
    },
  };

// a new version waits until you are on a board screen, never mid-flight
let swReg: ServiceWorkerRegistration | undefined;
let updateReady = false;
const updateSW = registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    swReg = reg;
    // a home-screen app resumes without reloading, so look for a new build
    // every time it comes to the front and every 15 minutes while it is open
    const look = (): void => { void reg?.update().catch(() => {}); };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') look(); });
    setInterval(look, 15 * 60 * 1000);
  },
  onNeedRefresh() {
    updateReady = true;
    document.dispatchEvent(new CustomEvent('milo:update-ready'));
    const settle = (): void => {
      const view = document.body.dataset.view ?? '';
      const busy = view.startsWith('run-') || view === 'done' || view.startsWith('lift-session') || view.startsWith('brain');
      if (busy) return;
      window.removeEventListener('hashchange', settle);
      void updateSW(true);
    };
    window.addEventListener('hashchange', settle);
    settle();
  },
});


(window as unknown as { __miloUpdate: unknown }).__miloUpdate = {
  ready: () => updateReady,
  check: async (): Promise<'ready' | 'current' | 'offline'> => {
    if (!navigator.onLine) return 'offline';
    try { await swReg?.update(); } catch { /* no network */ }
    // a new build has to download before it can wait its turn
    const coming = swReg?.installing;
    if (coming)
      await new Promise<void>((done) => {
        const look = (): void => {
          if (coming.state !== 'installing') done();
        };
        coming.addEventListener('statechange', look);
        look();
      });
    // workbox-window reports the waiting worker 200 ms after it installs
    await new Promise((r) => setTimeout(r, 500));
    return updateReady ? 'ready' : 'current';
  },
  apply: () => { void updateSW(true); },
};
