/**
 * Tiny safe markdown subset -> HTML (pure). ALL input is HTML-escaped first, so the output only ever contains the
 * tags emitted here: p, br, strong, code, pre, ul, ol, li, table, thead, tbody, tr, th, td (cells carry dir="auto").
 * Supported: paragraphs, **bold**, `inline code`, ``` fences, dash or star bullet lists, 1. numbered lists, # headings (rendered bold), pipe tables.
 */
const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => ESC[c]);

function inline(escaped: string): string {
  return escaped
    .split(/(`[^`\n]+`)/g)
    .map((seg, i) => (i % 2 ? `<code>${seg.slice(1, -1)}</code>` : seg.replace(/\*\*(?=\S)([^*]+?)(?<=\S)\*\*/g, '<strong>$1</strong>')))
    .join('');
}

const cells = (line: string): string[] => {
  let t = line.trim();
  if (t.startsWith('|')) t = t.slice(1);
  if (t.endsWith('|')) t = t.slice(0, -1);
  return t.split('|').map((c) => c.trim());
};
const isSep = (line: string): boolean => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);
const isRow = (line: string): boolean => line.includes('|');
const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;
const HEADING = /^\s*#{1,6}\s+(.*)$/;

export function renderMarkdown(src: string): string {
  const lines = escapeHtml(src ?? '').replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let i = 0;
  const isBlockStart = (l: string, next?: string): boolean =>
    !l.trim() || l.trimStart().startsWith('```') || BULLET.test(l) || NUMBERED.test(l) || HEADING.test(l) || (isRow(l) && next !== undefined && isSep(next));

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    if (line.trimStart().startsWith('```')) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith('```')) code.push(lines[i++]);
      i++; // closing fence (or the end of a block that is still streaming)
      out.push(`<pre><code>${code.join('\n')}</code></pre>`);
      continue;
    }

    if (isRow(line) && i + 1 < lines.length && isSep(lines[i + 1])) {
      const head = cells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim() && isRow(lines[i])) rows.push(cells(lines[i++]));
      const th = head.map((c) => `<th dir="auto">${inline(c)}</th>`).join('');
      const tr = rows.map((r) => `<tr>${head.map((_, k) => `<td dir="auto">${inline(r[k] ?? '')}</td>`).join('')}</tr>`).join('');
      out.push(`<table><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table>`);
      continue;
    }

    const bullet = BULLET.test(line);
    if (bullet || NUMBERED.test(line)) {
      const re = bullet ? BULLET : NUMBERED;
      const items: string[] = [];
      while (i < lines.length) {
        const m = re.exec(lines[i]);
        if (!m) break;
        items.push(`<li>${inline(m[1])}</li>`);
        i++;
      }
      out.push(bullet ? `<ul>${items.join('')}</ul>` : `<ol>${items.join('')}</ol>`);
      continue;
    }

    const h = HEADING.exec(line);
    if (h) { out.push(`<p><strong>${inline(h[1])}</strong></p>`); i++; continue; }

    const para: string[] = [line];
    i++;
    while (i < lines.length && !isBlockStart(lines[i], lines[i + 1])) para.push(lines[i++]);
    out.push(`<p>${para.map(inline).join('<br>')}</p>`);
  }
  return out.join('');
}
