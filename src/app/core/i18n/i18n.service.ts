import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal } from '@angular/core';

const store = {
  get: (k: string): string | null => { try { return typeof window === 'undefined' ? null : localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string): void => { try { if (typeof window !== 'undefined') localStorage.setItem(k, v); } catch { /* storage blocked (sandboxed preview) */ } },
};

export type Lang = 'ar' | 'en';
export type Dict = Record<string, string>;
export interface Messages { ar: Dict; en: Dict; }

@Injectable({ providedIn: 'root' })
export class I18n {
  readonly lang = signal<Lang>((store.get('rawaq:lang') as Lang) || 'ar');
  readonly dir = computed(() => (this.lang() === 'ar' ? 'rtl' : 'ltr'));
  readonly locale = computed(() => (this.lang() === 'ar' ? 'ar-KW' : 'en-GB'));
  private readonly dict = signal<Messages>({ ar: {}, en: {} });
  /** labels edited at runtime (master data); they win over every static message */
  private readonly overrides = signal<Messages>({ ar: {}, en: {} });

  private readonly doc = inject(DOCUMENT);
  constructor() {
    effect(() => {
      const el = this.doc.documentElement;
      el.lang = this.lang(); el.dir = this.dir();
      store.set('rawaq:lang', this.lang());
    });
  }
  /** Features register their own messages (merged, later wins). */
  add(m: Messages): void { this.dict.update((d) => ({ ar: { ...d.ar, ...m.ar }, en: { ...d.en, ...m.en } })); }
  /** replaces the runtime layer (used by master data) */
  setOverrides(m: Messages): void { this.overrides.set(m); }
  toggle(): void { this.lang.update((l) => (l === 'ar' ? 'en' : 'ar')); }
  t(key: string, params?: Record<string, string | number>): string {
    const d = this.dict();
    const o = this.overrides();
    let s = o[this.lang()][key] ?? d[this.lang()][key] ?? o.ar[key] ?? d.ar[key] ?? key;
    if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  }
  /** pick between two literal strings (for entity data that carries ar + en) */
  pick(ar: string, en?: string): string { return this.lang() === 'en' && en ? en : ar; }
  number(n: number, digits = 0): string {
    return n.toLocaleString('en', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }
  date(iso: string | number, opts: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short', year: 'numeric' }): string {
    // a date-only 'YYYY-MM-DD' is read as local midnight (not UTC); a full timestamp (e.g. invoicedAt) is parsed as is
    const d = typeof iso === 'number' ? new Date(iso) : new Date(iso.length === 10 ? iso + 'T00:00:00' : iso);
    return new Intl.DateTimeFormat(this.locale() + '-u-nu-latn', opts).format(d);
  }
  /** KWD with 3 decimals */
  money(n: number): string { return `${this.number(n, 3)} ${this.t('common.kwd')}`; }
}
