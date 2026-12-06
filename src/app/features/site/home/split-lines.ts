import { Pipe, PipeTransform } from '@angular/core';

/**
 * Splits a headline into at most 3 roughly balanced lines for the editorial line-by-line reveal.
 * Order: explicit "\n" → natural boundaries (" — ", sentence ends, Arabic/Latin commas, 2–3 parts) → balanced word groups.
 */
export function splitLines(text: string | null | undefined): string[] {
  const src = (text ?? '').trim();
  if (!src) return [];
  if (src.includes('\n')) return src.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 3);

  const parts = src.split(/\s+—\s+|(?<=[،,.؟?!:])\s+/u).map(s => s.trim()).filter(Boolean);
  if (parts.length >= 2 && parts.length <= 3) return parts;

  const words = src.split(/\s+/u);
  const k = words.length <= 3 ? 1 : words.length <= 7 ? 2 : 3;
  if (k === 1) return [src];
  const total = src.length;
  const out: string[] = [];
  let cur: string[] = [];
  let len = 0;
  for (let i = 0; i < words.length; i++) {
    cur.push(words[i]);
    len += words[i].length + 1;
    const left = words.length - i - 1;
    const need = k - out.length - 1; // groups still to start after this one
    if (need > 0 && left >= need && (len >= (total / k) * (out.length + 1) || left === need)) {
      out.push(cur.join(' '));
      cur = [];
    }
  }
  if (cur.length) out.push(cur.join(' '));
  return out;
}

/** {{ title | lines }} → string[] */
@Pipe({ name: 'lines' })
export class LinesPipe implements PipeTransform {
  transform(text: string | null | undefined): string[] { return splitLines(text); }
}
