import { esc } from '../../ui/dom';
import { miloMark } from '../../badge';
import { barList } from '../../ui/chart';
import { now } from '../../clock';
import { isEasyRoadWeek, roadWeekOn } from '../../run/road';
import { OLD_FOLDER } from '../data';
import { liftSubNav } from './pages';
import {
  daysAgo,
  defaultRest,
  exerciseById,
  loadLift,
  routineById,
  weeklyVolume,
  weekStreak,
  nextRoutine,
  sessionName,
  sessionsThisWeek,
  setsDone,
  volumeOf,
  type LiftState,
} from '../store';

const lb = (n: number): string => `${Math.round(n).toLocaleString('en-US')} lb`;

const day = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

function historyBlock(state: LiftState): string {
  if (state.sessions.length === 0)
    return `<p class="line sub">No sessions yet. The first one is the hard one.</p>`;
  const rows = [...state.sessions]
    .reverse()
    .slice(0, 12)
    .map((s) => {
      const lines = s.entries
        .filter((e) => e.sets.some((x) => x.done))
        .map((e) => {
          const ex = exerciseById(state, e.exerciseId);
          const done = e.sets.filter((x) => x.done);
          const reps = done.map((x) => x.reps).join(', ');
          return `<tr><td><a href="#/lift/exercise/${ex.id}">${esc(ex.name)}</a></td>
            <td>${done[0]?.weightLb || ''} × ${reps}</td></tr>`;
        })
        .join('');
      return `<details class="day"><summary><span>${day(s.date)} · ${esc(sessionName(state, s))}</span>
        <span class="sub">${setsDone(s)} sets · ${lb(volumeOf(s))}</span></summary>
        <table>${lines}</table></details>`;
    })
    .join('');
  return `<div class="hist"><p class="tag">History</p>${rows}</div>`;
}

/** quiet suggestions when a muscle is under the weekly band */
function nudges(state: LiftState): string {
  const volume = weeklyVolume(state);
  if (volume.size === 0) return '';
  const thin = [...volume.entries()].filter(([, sets]) => sets < 10);
  const rows = [...volume.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([label, value]) => ({ label, value, note: value < 10 ? '· room for more' : '' }));
  return `<div class="panel">
    <p class="tag">Sets this week<span>10–20 per muscle</span></p>
    ${barList(rows, ' sets')}
    ${
      thin.length
        ? `<p class="line sub">Light on ${thin
            .slice(0, 3)
            .map(([m]) => esc(m))
            .join(', ')} — one more set each would do it.</p>`
        : ''
    }
  </div>`;
}

export function liftTodayView(root: HTMLElement): () => void {
  const state = loadLift();
  const active = state.active;
  const next = nextRoutine(state);
  // what is under way wins over what is next, even if its routine has been deleted since
  const up = active
    ? {
        id: active.routineId,
        name: sessionName(state, active),
        ids: active.entries.map((e) => e.exerciseId),
        sets: active.entries.reduce((n, e) => n + e.sets.length, 0),
      }
    : next && {
        id: next.id,
        name: next.name,
        ids: next.items.map((i) => i.exerciseId),
        sets: next.items.reduce((n, i) => n + i.sets, 0),
      };
  const last = [...state.sessions].reverse().find((s) => s.routineId === up?.id);
  const others = state.routines.filter((r) => r.id !== up?.id && r.folder !== OLD_FOLDER);
  const note = (active ? routineById(state, active.routineId) : next)?.note;
  const easyWeek = isEasyRoadWeek(roadWeekOn(new Date(now())));

  root.innerHTML = `
    <section class="today">
      <header class="head">
        <span class="wordmark">${miloMark()}<b>MILO</b></span>
      </header>
      ${liftSubNav('')}
      <div class="hero">
        <p class="tag section">Lift · ${sessionsThisWeek(state)} this week${
          weekStreak(state) > 1 ? ` · ${weekStreak(state)}-week streak` : ''
        }${state.settings.deloadNext ? ' · deload next' : ''}</p>
        ${
          up
            ? `<h1>${esc(up.name)}<span><i> · </i>${
          active ? 'in progress' : last ? `last ${daysAgo(last.date)}` : 'not yet done'
        }</span></h1>
        <p class="line">${esc(up.ids.map((id) => exerciseById(state, id).name).join(' · '))}</p>
        <p class="line sub">${up.ids.length} exercises · ${up.sets} sets · ${defaultRest(state)}s rest</p>
        ${note ? `<p class="line sub">${esc(note)}</p>` : ''}
        ${easyWeek ? `<p class="line sub">Easy week: do 30–50% fewer sets.</p>` : ''}
        <a class="big tap" id="start" href="#/lift/session/${up.id}">${
          active ? 'CONTINUE' : 'START'
        }</a>`
            : `<h1>No routines<span><i> · </i>yet</span></h1>
        <p class="line">Make one, or let Milo build you a plan.</p>
        <a class="big tap" href="#/lift/routines">ROUTINES</a>`
        }
        ${
          others.length
            ? `<p class="line sub mid">or ${others
                .map((r) => `<a class="tap" href="#/lift/session/${r.id}">${esc(r.name)}</a>`)
                .join(' · ')}</p>`
            : ''
        }
      </div>
      ${nudges(state)}
      ${historyBlock(state)}
    </section>`;
  return () => {};
}
