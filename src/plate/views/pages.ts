import { miloMark } from '../../badge';
import { now } from '../../clock';
import { WEEK_PAGE } from '../../plan/train';
import { DAILY, FUEL, MEALS, NUMBERS, PREP } from '../../plan/food';
import { dayKey } from '../../ui/time';
import { loadPlate, prepWeek, setHeight, tick, tickPrep } from '../store';

const PAGES = [
  ['', 'Today'],
  ['numbers', 'Numbers'],
  ['prep', 'Prep'],
  ['fuel', 'Fuel'],
];

const subNav = (active: string): string =>
  `<nav class="subnav">${PAGES.map(
    ([id, label]) => `<a class="subtab tap${active === id ? ' on' : ''}" href="#/plate${id ? `/${id}` : ''}">${label}</a>`,
  ).join('')}</nav>`;

const shell = (active: string, body: string): string => `
  <section class="today week detail">
    <header class="head"><span class="wordmark">${miloMark()}<b>MILO</b></span></header>
    ${subNav(active)}
    ${body}
  </section>`;

const box = (on: boolean): string => `<i class="wk-box${on ? ' on' : ''}" aria-hidden="true"></i>`;
const stat = (big: string, small: string): string => `<p class="pl-stat"><b>${big}</b><span>${small}</span></p>`;
const list = (lines: string[]): string => `<ul class="pl-rows plain">${lines.map((l) => `<li><span>${l}</span></li>`).join('')}</ul>`;

const tickRow = (id: string, label: string, on: boolean, data: string): string =>
  `<li class="wk-row">
    <button class="wk-tick tap" ${data}="${id}" aria-pressed="${on}" aria-label="${label}">${box(on)}</button>
    <div><b>${label}</b></div><span></span>
  </li>`;

function todayPage(): string {
  const state = loadPlate();
  const today = new Date(now());
  const key = dayKey(today);
  const ticked = state.days[key] ?? [];
  const friday = today.getDay() === 5;
  const row = NUMBERS.protein.rows.find((r) => r.cm === state.heightCm);
  const done = PREP.rows.filter((r) => (state.prep[prepWeek(today)] ?? []).includes(r.id)).length;
  const [kcal, protein, rate] = NUMBERS.stats;
  return `<div class="hero">
      <p class="tag section">${NUMBERS.eyebrow}</p>
      <h1>${friday ? 'Maintenance' : kcal.big}<span><i> · </i>${friday ? 'eat at maintenance today' : kcal.small}</span></h1>
      <p class="line sub">${protein.big} ${protein.small}. ${protein.note}</p>
      <p class="line sub">${
        row
          ? `Your day: ${row.g} protein (${row.cm} cm). <a href="#/plate/numbers">Change height</a>`
          : '<a href="#/plate/numbers">Pick your height</a> to see your daily protein.'
      }</p>
      <p class="line sub">${rate.big} ${rate.small}. ${rate.note}</p>
      <ul class="wk-today" id="meals">
        ${MEALS.map((m) => tickRow(m.id, m.label, ticked.includes(m.id), 'data-t')).join('')}
      </ul>
      <p class="line sub">One tap: protein and plate done.</p>
      <ul class="wk-today" id="daily">
        ${DAILY.map((m) => tickRow(m.id, m.label, ticked.includes(m.id), 'data-t')).join('')}
      </ul>
    </div>
    ${
      friday
        ? `<div class="panel"><p class="tag">${WEEK_PAGE.friday.title}</p>${list(WEEK_PAGE.friday.lines)}</div>`
        : ''
    }
    <div class="panel">
      <p class="tag">${NUMBERS.plate.title}</p>
      ${list(NUMBERS.plate.lines)}
    </div>
    <a class="tipcard tap" href="#/plate/prep"><span class="tag">${PREP.session}</span>
      <b>${done} of ${PREP.rows.length} done this week</b><span class="line sub">${PREP.title}</span></a>
    <p class="line sub">${NUMBERS.foot}</p>`;
}

function numbersPage(): string {
  const n = NUMBERS;
  const state = loadPlate();
  return `<div class="hero">
      <p class="tag section">${n.eyebrow}</p>
      <h1>${n.title}</h1>
      <p class="line sub">${n.lead}</p>
    </div>
    <div class="panel">${n.stats.map((s) => `${stat(s.big, s.small)}<p class="line sub">${s.note}</p>`).join('')}</div>
    <div class="panel">
      <p class="tag">${n.protein.title}<span>${n.protein.head[0]} · ${n.protein.head[1]}</span></p>
      <ul class="pl-rows split" id="height">${n.protein.rows
        .map(
          (r) => `<li><button class="link tap${state.heightCm === r.cm ? ' on' : ''}" data-cm="${r.cm}"
            aria-pressed="${state.heightCm === r.cm}"><b>${r.cm} cm</b></button><span>${r.g}</span></li>`,
        )
        .join('')}</ul>
      <p class="line sub">${n.protein.foot}</p>
    </div>
    <div class="panel">
      <p class="tag">${n.look.title}</p>
      ${n.look.rows.map((r) => stat(r.big, r.small)).join('')}
      <p class="line sub">${n.look.foot}</p>
    </div>
    <div class="panel">
      <p class="tag">${n.plate.title}</p>
      <div class="plate-art">${plateArt()}</div>
      ${list(n.plate.lines)}
    </div>
    <div class="panel"><p class="tag">${n.more.title}</p>${list(n.more.lines)}</div>
    <div class="panel"><p class="tag">${n.less.title}</p>${list(n.less.lines)}</div>
    <p class="line sub">${n.foot}</p>`;
}

/** the plate as a circle, split as the plan draws it: 42% bhaji, 36% protein, 22% rice */
function plateArt(): string {
  const arc = (from: number, to: number): string => {
    const p = (a: number): string => `${60 + 52 * Math.cos(a)} ${60 + 52 * Math.sin(a)}`;
    return `M60 60 L${p(from)} A52 52 0 ${to - from > Math.PI ? 1 : 0} 1 ${p(to)} Z`;
  };
  const at = (share: number): number => share * 2 * Math.PI - Math.PI / 2;
  return `<svg viewBox="0 0 120 120" width="120" height="120" role="img" aria-label="Plate split into vegetables, protein and one staple">
    <path d="${arc(at(0), at(0.42))}" fill="var(--walk-dim)" stroke="var(--line)"/>
    <path d="${arc(at(0.42), at(0.78))}" fill="var(--run-dim)" stroke="var(--line)"/>
    <path d="${arc(at(0.78), at(1))}" fill="var(--panel)" stroke="var(--muted)"/>
  </svg>`;
}

function prepPage(): string {
  const p = PREP;
  const state = loadPlate();
  const have = state.prep[prepWeek(new Date(now()))] ?? [];
  return `<div class="hero">
      <p class="tag section">${p.eyebrow}</p>
      <h1>${p.title}</h1>
      <p class="line sub">${p.lead}</p>
    </div>
    <div class="panel">
      <p class="tag">${p.session}</p>
      <ul class="wk-today" id="prep">${p.rows
        .map(
          (r) => `<li class="wk-row">
            <button class="wk-tick tap" data-p="${r.id}" aria-pressed="${have.includes(r.id)}" aria-label="${r.task}">${box(have.includes(r.id))}</button>
            <div><b>${r.task}</b><p class="sub">${p.head[1]}: ${r.on} · ${p.head[2]}: ${r.covers}</p></div><span></span>
          </li>`,
        )
        .join('')}</ul>
      <p class="line sub">Ticks start fresh every Monday.</p>
    </div>
    <div class="panel"><p class="tag">${p.prawns.title}</p>${list(p.prawns.lines)}</div>
    <div class="panel"><p class="tag">${p.fallbacks.title}</p>${list(p.fallbacks.lines)}</div>
    <div class="panel"><p class="tag">${p.rice.title}</p>${p.rice.rows.map((r) => stat(r.big, r.small)).join('')}</div>
    <div class="panel">
      ${stat(p.coffee.big, p.coffee.small)}
      <p class="tag">${p.coffee.title}</p>
      <p class="line">${p.coffee.how}</p>
      <p class="line sub">${p.coffee.foot}</p>
    </div>
    <p class="line sub">${p.foot}</p>`;
}

function fuelPage(): string {
  const f = FUEL;
  return `<div class="hero">
      <p class="tag section">${f.eyebrow}</p>
      <h1>${f.title}</h1>
      <p class="line sub">${f.lead}</p>
    </div>
    <div class="panel">
      <p class="tag">${f.fibre.title}</p>
      <p class="line sub">${f.fibre.now} · ${f.fibre.target}</p>
      <ul class="pl-rows split">${f.fibre.rows.map((r) => `<li><b>${r.what}</b><span>${r.g}</span></li>`).join('')}</ul>
      <p class="line sub">${f.fibre.foot}</p>
    </div>
    <div class="panel"><p class="tag">${f.vitaminD.title}</p>${list(f.vitaminD.lines)}</div>
    <div class="panel"><p class="tag">${f.omega.title}</p>${list(f.omega.lines)}</div>
    <div class="panel">${f.budget.map((b) => stat(b.big, b.small)).join('')}</div>
    ${f.shops
      .map((s) => `<div class="panel"><p class="tag">${s.when}</p><p class="line"><b>${s.where}</b></p><p class="line sub">${s.buy}</p></div>`)
      .join('')}
    <p class="line sub">${f.foot}</p>`;
}

export function plateView(root: HTMLElement, page: string): () => void {
  const paint = (): void => {
    const body = page === 'numbers' ? numbersPage() : page === 'prep' ? prepPage() : page === 'fuel' ? fuelPage() : todayPage();
    root.innerHTML = shell(PAGES.some(([id]) => id === page) ? page : '', body);
  };
  paint();
  const onClick = (ev: Event): void => {
    const el = ev.target as HTMLElement;
    const t = el.closest<HTMLElement>('[data-t]');
    const p = el.closest<HTMLElement>('[data-p]');
    const cm = el.closest<HTMLElement>('[data-cm]');
    if (t) tick(t.dataset.t!, dayKey(new Date(now())));
    else if (p) tickPrep(p.dataset.p!, new Date(now()));
    else if (cm) setHeight(loadPlate().heightCm === Number(cm.dataset.cm) ? undefined : Number(cm.dataset.cm));
    else return;
    paint();
  };
  root.addEventListener('click', onClick);
  return () => root.removeEventListener('click', onClick);
}
