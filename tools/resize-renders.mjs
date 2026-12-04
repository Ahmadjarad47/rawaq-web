// Generates <name>-800.webp and <name>-1400.webp next to every public/renders/**/<name>.webp (skips widths >= original).
import sharp from 'sharp';
import { readdir, stat } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'renders');
const WIDTHS = [800, 1400];

async function* walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (/\.webp$/.test(e.name) && !/-(800|1400)\.webp$/.test(e.name)) yield p;
  }
}

for await (const file of walk(root)) {
  const { width } = await sharp(file).metadata();
  for (const w of WIDTHS) {
    if (w >= width) continue;
    const out = file.replace(/\.webp$/, `-${w}.webp`);
    await sharp(file).resize({ width: w }).webp({ quality: 78, effort: 5 }).toFile(out);
    console.log(out.slice(root.length + 1), (await stat(out)).size);
  }
}
