import { miloMark } from '../../badge';
import { now } from '../../clock';
import { roadWeekOn } from '../../run/road';
import {
  CARDIO,
  EVERY_LIFT,
  MOVE_PAGE,
  SAME_DAY,
  STRENGTH,
  TRAIN_PAGE,
  TRAIN_WEEK,
  WEEK_PAGE,
} from '../../plan/train';
import { DAY_PAGE, WEEKDAY, currentSlot } from '../../plan/day';
import { DEFAULT_PLAN, KINDS, weekday } from '../model';
import { loadWeek } from '../store';
import { subNav } from './pages';

const shell = (active: string, body: string): string => `
  <section class="today week detail">
    <header class="head"><span class="wordmark">${miloMark()}<b>MILO</b></span></header>
    ${subNav(active)}
    ${body}
  </section>`;

const stat = (big: string, small: string): string => `<p class="pl-stat"><b>${big}</b><span>${small}</span></p>`;

const days = (): string =>
  `<ul class="pl-rows days">${TRAIN_WEEK.map(
    (d) => `<li><em>${d.day}</em><b>${d.title}</b><span>${d.sub}</span></li>`,
  ).join('')}</ul>`;

/** the Week page and the Train page, in the plan's words */
export function weekTrainView(root: HTMLElement): void {
  const w = WEEK_PAGE;
  const total = CARDIO.parts.reduce((n, p) => n + p.min, 0);
  root.innerHTML = shell(
    'train',
    `<div class="hero">
      <p class="tag section">${w.eyebrow}</p>
      <h1>${w.title}</h1>
      <p class="line sub">${w.lead}</p>
    </div>
    <div class="panel">
      <p class="tag">${TRAIN_PAGE.eyebrow}</p>
      <p class="line"><b>${TRAIN_PAGE.title}</b></p>
      <p class="line sub">${TRAIN_PAGE.lead}</p>
      ${days()}
    </div>
    <div class="panel">
      <p class="tag">${w.eachSession.title}</p>
      <ul class="pl-rows plain">${w.eachSession.lines.map((l) => `<li><b>${l}</b></li>`).join('')}</ul>
      <p class="line sub">${w.eachSession.foot}</p>
    </div>
    ${STRENGTH.map(
      (s) => `<div class="panel">
        <p class="tag">${s.heading}</p>
        ${
          s.summary
            ? `<p class="line">${s.summary}</p>`
            : `<ul class="pl-rows split">${s.lines.map((l) => `<li><b>${l.label}</b><span>${l.text}</span></li>`).join('')}</ul>`
        }
        <a class="link tap" href="#/lift/session/${s.id}">Start ${s.name}</a>
      </div>`,
    ).join('')}
    <p class="line sub">${EVERY_LIFT}</p>
    <div class="panel">
      <p class="tag">${CARDIO.title}</p>
      ${stat(CARDIO.total, '')}
      <div class="barlist">${CARDIO.parts
        .map(
          (p) => `<div class="barrow"><span>${p.label}</span><i><b style="width:${(p.min / total) * 100}%"></b></i>
            <span class="mono">${p.about}</span></div>`,
        )
        .join('')}</div>
      <p class="line sub">${CARDIO.foot}</p>
    </div>
    <p class="line sub">${SAME_DAY}</p>
    <div class="panel">
      <p class="tag">${w.friday.title}</p>
      <ul class="pl-rows plain">${w.friday.lines.map((l) => `<li><span>${l}</span></li>`).join('')}</ul>
    </div>
    <div class="panel">
      <p class="tag">${w.road.title}</p>
      ${w.road.facts.map((f) => stat(f.big, f.small)).join('')}
    </div>
    <div class="panel">
      <p class="tag">${w.signs.title}</p>
      <p class="line">${w.signs.line}</p>
    </div>`,
  );
}

/** the Move page */
export function weekMoveView(root: HTMLElement): void {
  const m = MOVE_PAGE;
  const here = roadWeekOn(new Date(now()));
  const easy = [4, 8, 12];
  root.innerHTML = shell(
    'move',
    `<div class="hero">
      <p class="tag section">${m.eyebrow}</p>
      <h1>${m.title}</h1>
      <p class="line sub">${m.lead}</p>
    </div>
    ${m.cards
      .map(
        (c) => `<div class="panel">
          <p class="tag">${c.title}<span>${c.when}</span></p>
          <p class="line">${c.how}</p>
        </div>`,
      )
      .join('')}
    <div class="panel">
      ${stat(m.jumps.big, m.jumps.small)}
      <p class="line sub">${m.jumps.foot}</p>
    </div>
    <div class="panel">
      <p class="tag">${m.road.title}<span>${m.road.sub}</span></p>
      <div class="pl-road">${Array.from({ length: m.road.weeks }, (_, i) => {
        const wk = i + 1;
        return `<i class="${easy.includes(wk) ? 'easy' : ''}${wk === here ? ' now' : ''}">${wk}</i>`;
      }).join('')}</div>
      <ul class="pl-rows plain">${m.road.phases.map((p) => `<li><b>${p.name}</b><span>${p.what}</span></li>`).join('')}</ul>
      <p class="line sub">${m.road.foot}</p>
    </div>`,
  );
}

/** what the 6 pm slot says: today's session from the week, in the plan's words */
function trainToday(day: number): { title: string; sub: string } {
  const kind = loadWeek().plan[day];
  if (kind === DEFAULT_PLAN[day]) return TRAIN_WEEK[day];
  const k = KINDS.find((x) => x.id === kind)!;
  return { title: k.label, sub: k.line };
}

/** Your day: a weekday timeline with the current slot marked, then the weekend */
export function weekDayView(root: HTMLElement): () => void {
  const paint = (): void => {
    const d = new Date(now());
    const day = weekday(d);
    const slot = day < 5 ? currentSlot(d.getHours() * 60 + d.getMinutes()) : -1;
    const train = trainToday(day);
    root.innerHTML = shell(
      'day',
      `<div class="hero">
        <p class="tag section">${DAY_PAGE.eyebrow}</p>
        <h1>${DAY_PAGE.title}</h1>
        <p class="line sub">${DAY_PAGE.lead}</p>
      </div>
      <div class="panel">
        <p class="tag">${DAY_PAGE.weekday}</p>
        <ol class="pl-time">${WEEKDAY.map((s, i) => {
          const state = slot < 0 ? '' : i === slot ? ' now' : i < slot ? ' past' : '';
          const note = s.train && day < 5 ? `${train.title}. ${train.sub}.` : s.note;
          const title = s.href ? `<a href="${s.href}">${s.title}</a>` : s.title;
          return `<li class="pl-slot${state}"${i === slot ? ' aria-current="time"' : ''}>
            <span class="mono">${s.at}</span><div><b>${title}</b><span>${note}</span></div></li>`;
        }).join('')}</ol>
      </div>
      ${[DAY_PAGE.saturday, DAY_PAGE.sunday]
        .map((x) => `<div class="panel"><p class="tag">${x.title}</p><ul class="pl-rows plain">${x.lines.map((l) => `<li><span>${l}</span></li>`).join('')}</ul></div>`)
        .join('')}
      <div class="panel">
        <p class="tag">${DAY_PAGE.study.title}</p>
        <p class="line">${DAY_PAGE.study.line}</p>
      </div>`,
    );
  };
  paint();
  // no timer: it looks again when the app comes back to the front
  const onShow = (): void => {
    if (document.visibilityState === 'visible') paint();
  };
  document.addEventListener('visibilitychange', onShow);
  return () => document.removeEventListener('visibilitychange', onShow);
}
