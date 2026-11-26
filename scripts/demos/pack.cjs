/**
 * Pack rendered poses into what the app loads: one WebP strip per exercise
 * (the loop, start to far end, stacked top to bottom) and one WebP per mistake,
 * then write src/lift/demos.gen.ts so the app knows which exist.
 *
 *   npm i --no-save sharp && node scripts/demos/pack.cjs frames/ [--width 500]
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const args = process.argv.slice(2);
const dir = args[0];
const width = Number(args[args.indexOf('--width') + 1]) || 500;
const height = Math.round(width / 1.25);
const out = path.join(__dirname, '../../public/demos');
const gen = path.join(__dirname, '../../src/lift/demos.gen.ts');

async function strip(files) {
  const tiles = await Promise.all(
    files.map(async (f, i) => ({ input: await sharp(f).resize(width, height).toBuffer(), left: 0, top: i * height })),
  );
  return sharp({ create: { width, height: height * files.length, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(tiles)
    .webp({ quality: 70, alphaQuality: 70, effort: 6 });
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const index = {};
  let bytes = 0;
  for (const id of fs.readdirSync(dir).sort()) {
    const shots = fs.readdirSync(path.join(dir, id)).sort();
    const loop = shots.filter((f) => f.startsWith('loop-')).map((f) => path.join(dir, id, f));
    const mistakes = shots.filter((f) => f.startsWith('mistake-')).map((f) => path.join(dir, id, f));
    bytes += (await (await strip(loop)).toFile(path.join(out, `${id}.webp`))).size;
    for (const [j, f] of mistakes.entries())
      bytes += (await sharp(f).resize(width, height).webp({ quality: 70, alphaQuality: 70, effort: 6 }).toFile(path.join(out, `${id}-m${j}.webp`))).size;
    index[id] = [loop.length, mistakes.length];
  }
  fs.writeFileSync(
    gen,
    `/** Written by scripts/demos/pack.cjs: exercise id → [loop frames, mistakes] rendered in Blender. */\n` +
      `export const DEMOS: Record<string, [number, number]> = ${JSON.stringify(index)};\n`,
  );
  console.log(`${Object.keys(index).length} demos, ${(bytes / 1024).toFixed(0)} kB → public/demos`);
})();
