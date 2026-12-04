// Re-creates the subset hero fonts in public/fonts from the originals in tools/fonts-src.
// Requires uv (uvx). Run: node tools/subset-fonts.mjs
import { execFileSync } from 'node:child_process';
const AR = 'U+0600-06FF,U+200C-200E,U+2010-2011,U+0020-0040';
const LAT = 'U+0020-007E,U+00A0-00FF,U+2013-2014,U+2018-201D,U+2026,U+20AC';
const jobs = [
  ['naskh-500-ar', AR], ['naskh-700-ar', AR],
  ['cormorant-500-lat', LAT], ['cormorant-600-lat', LAT],
];
for (const [name, unicodes] of jobs) {
  execFileSync('uvx', ['--with', 'brotli', '--from', 'fonttools', 'fonttools', 'subset',
    `tools/fonts-src/${name}.woff2`, `--unicodes=${unicodes}`, '--layout-features=*',
    '--flavor=woff2', '--no-hinting', '--desubroutinize', `--output-file=public/fonts/${name}.woff2`],
    { stdio: 'inherit', shell: true });
}
