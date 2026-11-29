import { esc } from '../ui/dom';
import { DEMOS } from './demos.gen';

/**
 * The Blender-rendered demos: per exercise, one strip of frames from the start
 * to the far end of the rep, top to bottom, and one image per mistake. The loop
 * plays the strip forwards and back, as the SVG figure does.
 */

/** phones only: iPad and laptop widths (the app's 700 px line) keep the drawn figure */
export const hasDemo = (id: string): boolean => id in DEMOS && !matchMedia('(min-width: 700px)').matches;

const strip = (id: string, i: number, cls: string, label: string): string =>
  `<div class="demo${cls ? ` ${cls}` : ''}" role="img" aria-label="${esc(label)}"
    style="--n:${DEMOS[id][0]};--i:${i};background-image:url(/demos/${id}.webp)"></div>`;

/** the start or the finish of the rep */
export function demoStill(id: string, which: 'start' | 'end', label: string): string {
  return strip(id, which === 'start' ? 0 : DEMOS[id][0] - 1, '', label);
}

/** the mistake at that index among the exercise's mistakes, or nothing */
export function demoMistake(id: string, j: number, label: string): string {
  return j < DEMOS[id][1] ? `<img class="demo demo-m" src="/demos/${id}-m${j}.webp" alt="${esc(label)}" decoding="async">` : '';
}

/** Show the first frame in host and return how to show any phase; ui/scrub moves it. */
export function demoMount(host: HTMLElement, id: string, label: string): (phase: number) => void {
  const n = DEMOS[id][0];
  host.innerHTML = strip(id, 0, 'demo-live', label);
  const el = host.firstElementChild as HTMLElement;
  let shown = 0;
  return (phase) => {
    const there = phase < 0.5 ? phase * 2 : 2 - phase * 2;
    const i = Math.round(there * (n - 1));
    if (i !== shown) el.style.setProperty('--i', String((shown = i)));
  };
}
