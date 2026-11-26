/**
 * Solved joints for the Blender renders: every exercise's loop, sampled from
 * the start to the far end, plus its mistakes. Same solver as the app.
 *
 *   node scripts/demos/export.ts out.json [id ...]
 */
import { writeFileSync } from 'node:fs';
import { bodyAt, joint, prepare, type Body, type GearItem, type Pt } from '../../src/lift/figure.ts';
import { LIBRARY } from '../../src/lift/library.ts';
import { POSES } from '../../src/lift/poses.ts';

/** frames from the start to the far end; the app plays them there and back */
const STEPS = 13;

const [out, ...ids] = process.argv.slice(2);
const pick = ids.length ? ids : Object.keys(POSES);

const BARS = ['bb', 'smith', 'ez', 'trap'];
/** the muscle that lights up in each demo */
const MUSCLE = new Map(LIBRARY.map((e) => [e.id, e.muscle]));

/** every piece of equipment with its anchor worked out the way the app does it */
const place = (b: Body, g: GearItem) => {
  const base: Pt = g.at ? joint(b, g.at) : [g.x ?? 0, g.y ?? 0];
  return {
    ...g,
    pt: g.o ? [base[0] + g.o[0], base[1] + g.o[1]] : base,
    from: g.f ? joint(b, g.f) : null,
  };
};

const pose = (b: Body, gear: GearItem[]) => ({
  ...b,
  gear: gear.map((g) => place(b, g)),
  // where a bar rests decides the grip width and which way the elbows point
  bar_at: gear.find((g) => BARS.includes(g.k))?.at ?? null,
});

const all = pick.map((id) => {
  const moves = POSES[id];
  if (!moves) throw new Error(`no poses for ${id}`);
  const fig = prepare(moves);
  const gear = moves.gear ?? [];
  const steps = fig.loop.length > 1 ? STEPS : 1;
  return {
    id,
    view: fig.view,
    muscle: MUSCLE.get(id) ?? null,
    box: fig.box,
    floor: fig.floor !== null,
    loop: Array.from({ length: steps }, (_, i) => pose(bodyAt(fig, steps > 1 ? (i / (steps - 1)) * 0.5 : 0), gear)),
    mistakes: fig.mistakes.map((_, m) => pose(bodyAt(fig, { mistake: m }), gear)),
  };
});

writeFileSync(out, JSON.stringify(all));
console.log(`${all.length} exercises → ${out}`);
