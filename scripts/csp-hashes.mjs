// Post-build: hash every inline executable <script> in the built HTML and emit a Content-Security-Policy that allows exactly those.
// (Angular's autoCsp cannot be combined with SSR/prerender, and the build inlines a few scripts: theme bootstrap, event-replay contract, critical-CSS loader.)
// usage: node scripts/csp-hashes.mjs <browserDistDir> nginx <outFile>   -> nginx snippet with add_header
//        node scripts/csp-hashes.mjs <browserDistDir> netlify           -> <browserDistDir>/_headers
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [dir, mode, out] = process.argv.slice(2);
if (!dir || !['nginx', 'netlify'].includes(mode)) {
  console.error('usage: csp-hashes.mjs <dir> <nginx|netlify> [outFile]');
  process.exit(1);
}

const htmlFiles = (d) =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? htmlFiles(p) : p.endsWith('.html') ? [p] : [];
  });

const hashes = new Set();
for (const f of htmlFiles(dir)) {
  for (const m of readFileSync(f, 'utf8').matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = m[1];
    if (/\bsrc=/i.test(attrs) || /type=["']application\/(json|ld\+json)["']/i.test(attrs) || !m[2].trim()) continue;
    hashes.add(`'sha256-${createHash('sha256').update(m[2], 'utf8').digest('base64')}'`);
  }
}

const csp = [
  "default-src 'self'",
  `script-src 'self' 'wasm-unsafe-eval' ${[...hashes].join(' ')}`.trim(),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  // blob: three's GLTFLoader fetches the admin's picked GLB, the model's object URL and every embedded texture (ImageBitmapLoader) from blob: URLs (part 28)
  "connect-src 'self' blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

if (mode === 'nginx') {
  if (!out) throw new Error('outFile required for nginx mode');
  writeFileSync(out, `add_header Content-Security-Policy "${csp}" always;\n`);
} else {
  writeFileSync(join(dir, '_headers'), `/*\n  Content-Security-Policy: ${csp}\n`);
}
console.log(`[csp] ${hashes.size} inline script hash(es) -> ${mode}`);
