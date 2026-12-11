// Post-build: write sitemap.xml + robots.txt next to the prerendered pages.
// usage: node scripts/seo-files.mjs <browserDistDir> [--noindex]
//   RAWAQ_SITE_URL overrides the public origin (default https://rawaqkw.com)
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const args = process.argv.slice(2);
const noindex = args.includes('--noindex');
const dir = args.find((a) => !a.startsWith('--'));
if (!dir) {
  console.error('usage: seo-files.mjs <browserDistDir> [--noindex]');
  process.exit(1);
}
const site = (process.env.RAWAQ_SITE_URL || 'https://rawaqkw.com').replace(/\/+$/, '');

if (noindex) {
  writeFileSync(join(dir, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  console.log('[seo] --noindex: robots.txt disallows everything, no sitemap');
  process.exit(0);
}

const indexFiles = (d) =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    if (statSync(p).isDirectory()) return n === 'admin' || n === 'dev' ? [] : indexFiles(p);
    return n === 'index.html' ? [p] : [];
  });

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const today = new Date().toISOString().slice(0, 10);

const urls = [];
for (const f of indexFiles(dir)) {
  const html = readFileSync(f, 'utf8');
  const robots = html.match(/<meta[^>]+name=["']robots["'][^>]*>/i)?.[0] ?? '';
  if (/noindex/i.test(robots)) continue;
  const rel = relative(dir, join(f, '..')).split(sep).filter(Boolean).map(encodeURIComponent).join('/');
  urls.push(site + '/' + rel);
}
urls.sort();

const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  urls.map((u) => `  <url>\n    <loc>${esc(u)}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`).join('\n') + `\n</urlset>\n`;
writeFileSync(join(dir, 'sitemap.xml'), xml);
writeFileSync(join(dir, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /dev/\n\nSitemap: ${site}/sitemap.xml\n`);
console.log(`[seo] ${urls.length} urls -> sitemap.xml`);
