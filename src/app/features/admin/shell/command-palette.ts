import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, ViewEncapsulation, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { MESSAGES as AUTH_MESSAGES } from '../../../core/auth/auth.i18n';
import { I18n, Messages } from '../../../core/i18n/i18n.service';
import { DATA_MODE } from '../../../data/data.config';
import { SearchApi } from '../../../data/http/search.api';
import {
  GROUP_ICON, GROUP_PAGE, PaletteLink, PaletteRow, RecentHit, RecentState, SearchGroup, SearchGroupType, SearchHit, SearchResult,
  filterLinks, isCodeTitle, isSearchable, moveActive, paletteRows, parseRecent, pushRecentHit, pushRecentQuery, recentKey, statusTone,
} from '../../../domain/search/search';
import { PermKey } from '../../../domain/users/user';
import { COMMON } from '../../../i18n/common';
import { Pill, TPipe } from '../../../shared/ui';
import { MESSAGES as MESSAGING_MESSAGES } from '../messages/messages.i18n';
import { NAV, permOf } from '../nav';
import { FOLLOWUP_MESSAGES } from '../quotes/quotes.followup.i18n';
import { MESSAGES as SETUP_MESSAGES } from '../setup/setup.i18n';
import { SEARCH_MESSAGES } from './search.i18n';

/** a titled block of rows (the index is the row's place in the keyboard order) */
interface Section { key: string; title: string; icon?: string; clearable?: boolean; group?: SearchGroupType; rows: { row: PaletteRow; index: number }[] }

/** the labels of the menu in both languages, so «go to» matches Arabic and English whatever the UI language is */
const LABELS: Messages = [COMMON, AUTH_MESSAGES, SETUP_MESSAGES, MESSAGING_MESSAGES, FOLLOWUP_MESSAGES, SEARCH_MESSAGES]
  .reduce<Messages>((all, m) => ({ ar: { ...all.ar, ...m.ar }, en: { ...all.en, ...m.en } }), { ar: {}, en: {} });

/** the quick actions and the permission each needs (spec 14 §11) */
const ACTIONS: { key: string; route: string; perm: PermKey }[] = [
  { key: 'search.act.order', route: '/admin/orders?new=1', perm: 'orders.create' },
  { key: 'search.act.quote', route: '/configurator', perm: 'quotes.view' },
  { key: 'search.act.customer', route: '/admin/customers?new=1', perm: 'customers.create' },
  { key: 'search.act.survey', route: '/admin/surveys/new', perm: 'quotes.edit' },
];
const DEBOUNCE_MS = 250;

/**
 * The command palette of the admin (part 14, docs/modules/14-search.md): one box that searches the records over `GET /search` (debounced, the newest
 * answer wins), shows the recent searches and opened records, the quick actions and every page of the menu the user may open; the arrow keys walk all
 * rows (`role=listbox`, `aria-activedescendant`), Enter opens, Esc closes. Opened by the admin shell (Ctrl+K / ⌘K or the top-bar button) in a MatDialog.
 */
@Component({
  selector: 'app-command-palette',
  imports: [TPipe, Pill, MatIconModule, MatButtonModule, MatProgressBarModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: './command-palette.html',
  styleUrl: './command-palette.scss',
})
export class CommandPalette {
  protected readonly i18n = inject(I18n);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly ref = inject<MatDialogRef<CommandPalette>>(MatDialogRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** the demo build has no API: the palette offers the actions and pages only */
  private readonly api = DATA_MODE === 'http' ? inject(SearchApi) : null;
  protected readonly online = !!this.api;

  protected readonly q = signal('');
  /** the answer of the last search that finished (kept while the next one runs, so the list does not blink) */
  protected readonly result = signal<SearchResult | null>(null);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly active = signal(0);
  private seq = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  private readonly storeKey = computed(() => recentKey(this.auth.currentUser()?.id));
  protected readonly recent = signal<RecentState>({ queries: [], hits: [] });

  protected readonly typing = computed(() => this.q().trim().length > 0);
  protected readonly searchable = computed(() => isSearchable(this.q()));
  /** the groups of the answer, while the box still holds a searchable text */
  protected readonly groups = computed<SearchGroup[]>(() => (this.online && this.searchable() ? (this.result()?.groups ?? []) : []));

  private readonly actions = computed<PaletteLink[]>(() =>
    ACTIONS.filter((a) => this.auth.can(a.perm)).map((a) => ({ key: a.key, icon: 'plus', route: a.route, labelAr: LABELS.ar[a.key] ?? a.key, labelEn: LABELS.en[a.key] ?? a.key })));
  /** the pages of the menu the user may open (the same rule as the admin shell's menu) */
  private readonly pages = computed<PaletteLink[]>(() =>
    NAV.filter((n) => (!n.httpOnly || DATA_MODE === 'http') && this.auth.can(`${permOf(n)}.view`))
      .map((n) => ({ key: n.key, icon: n.icon, route: '/admin/' + n.path, labelAr: LABELS.ar[n.key] ?? this.i18n.t(n.key), labelEn: LABELS.en[n.key] ?? this.i18n.t(n.key) })));

  protected readonly sections = computed<Section[]>(() => {
    const typing = this.typing();
    const q = this.q();
    const queries = typing ? [] : this.recent().queries;
    const hits = typing ? [] : this.recent().hits;
    const actions = filterLinks(this.actions(), q);
    const pages = filterLinks(this.pages(), q);
    const rows = paletteRows(this.groups(), [...actions, ...pages], queries, hits);
    const sections: Section[] = [];
    const at = (key: string, title: string, extra: Partial<Section> = {}): Section => {
      let s = sections.find((x) => x.key === key);
      if (!s) { s = { key, title, rows: [], ...extra }; sections.push(s); }
      return s;
    };
    const actionKeys = new Set(actions.map((a) => a.key));
    rows.forEach((row, index) => {
      const item = { row, index };
      switch (row.kind) {
        case 'query': at('recent', this.i18n.t('search.recent'), { icon: 'history', clearable: true }).rows.push(item); break;
        case 'recent': at('recent-hits', this.i18n.t('search.recentHits'), { icon: 'history', clearable: !queries.length }).rows.push(item); break;
        case 'hit': case 'more': at('g-' + row.group, this.groupName(row.group), { icon: GROUP_ICON[row.group], group: row.group }).rows.push(item); break;
        case 'link': (actionKeys.has(row.link.key) ? at('actions', this.i18n.t('search.actions'), { icon: 'ai' }) : at('pages', this.i18n.t('search.goto'), { icon: 'menu' })).rows.push(item); break;
      }
    });
    return sections;
  });
  private readonly rows = computed(() => this.sections().flatMap((s) => s.rows.map((r) => r.row)));
  protected readonly activeId = computed(() => this.rows()[this.active()]?.id ?? null);
  /** the line under the box: why there are no hits */
  protected readonly note = computed<string | null>(() => {
    if (!this.typing()) return null;
    if (!this.online) return this.i18n.t('search.offline');
    if (!this.searchable()) return this.i18n.t('search.min');
    if (this.failed()) return this.i18n.t('search.error');
    if (this.loading() && !this.result()) return this.i18n.t('search.loading');
    if (this.result() && !this.loading() && !this.groups().length) return this.i18n.t('search.noResults', { q: this.q().trim() });
    return null;
  });
  protected readonly isMac = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);

  constructor() {
    this.i18n.add(SEARCH_MESSAGES);
    this.recent.set(this.readRecent());
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
    // the active row stays inside the list, and stays a real row when the list shrinks
    effect(() => {
      const n = this.rows().length;
      if (this.active() >= n) untracked(() => this.active.set(Math.max(0, n - 1)));
    });
    effect(() => {
      const id = this.activeId();
      if (id) queueMicrotask(() => this.host.ownerDocument.getElementById(id)?.scrollIntoView?.({ block: 'nearest' }));
    });
  }

  // ------------------------------------------------------------------------------------------------------------------------ input

  protected onInput(e: Event): void { this.setQuery((e.target as HTMLInputElement).value); }

  private setQuery(v: string, now = false): void {
    this.q.set(v);
    this.active.set(0);
    clearTimeout(this.timer);
    this.failed.set(false);
    if (!this.api || !isSearchable(v)) { this.seq++; this.loading.set(false); this.result.set(null); return; }
    if (now) void this.run(v);
    else this.timer = setTimeout(() => void this.run(v), DEBOUNCE_MS);
  }

  private async run(text: string): Promise<void> {
    if (!this.api) return;
    const n = ++this.seq;
    this.loading.set(true);
    try {
      const r = await this.api.search(text);
      if (n === this.seq) { this.result.set(r); this.failed.set(false); this.active.set(0); }
    } catch {
      if (n === this.seq) { this.result.set(null); this.failed.set(true); }
    } finally {
      if (n === this.seq) this.loading.set(false);
    }
  }

  protected onKey(e: KeyboardEvent): void {
    if (e.key === 'Enter') {
      e.preventDefault();
      const row = this.rows()[this.active()];
      if (row) this.choose(row);
      return;
    }
    const next = moveActive(this.active(), this.rows().length, e.key);
    if (next !== null) { e.preventDefault(); this.active.set(next); }
  }

  // ------------------------------------------------------------------------------------------------------------------------ choose

  protected choose(row: PaletteRow): void {
    switch (row.kind) {
      case 'query': this.setQuery(row.q, true); this.focusBox(); return;
      case 'hit': this.remember(row.hit, true); this.go(row.hit.route); return;
      case 'recent': this.remember(row.hit, false); this.go(row.hit.route); return;
      case 'more': this.rememberQuery(); this.go(GROUP_PAGE[row.group]); return;
      case 'link': this.go(row.link.route); return;
    }
  }
  protected hover(index: number): void { if (this.active() !== index) this.active.set(index); }
  protected close(): void { this.ref.close(); }
  protected clearRecent(): void { this.saveRecent({ queries: [], hits: [] }); this.active.set(0); this.focusBox(); }

  private go(route: string): void {
    this.ref.close();
    void this.router.navigateByUrl(route);
  }
  private focusBox(): void { this.host.querySelector<HTMLInputElement>('input.pal-input')?.focus(); }

  // ------------------------------------------------------------------------------------------------------------------------ recent (localStorage, per user)

  private remember(hit: RecentHit, withQuery: boolean): void {
    const s = this.recent();
    this.saveRecent({ queries: withQuery ? pushRecentQuery(s.queries, this.q()) : s.queries, hits: pushRecentHit(s.hits, hit) });
  }
  private rememberQuery(): void { const s = this.recent(); this.saveRecent({ ...s, queries: pushRecentQuery(s.queries, this.q()) }); }
  private readRecent(): RecentState {
    try { return parseRecent(localStorage.getItem(this.storeKey())); } catch { return { queries: [], hits: [] }; }
  }
  private saveRecent(s: RecentState): void {
    this.recent.set(s);
    try { localStorage.setItem(this.storeKey(), JSON.stringify(s)); } catch { /* storage blocked: the history lives until the palette closes */ }
  }

  // ------------------------------------------------------------------------------------------------------------------------ view helpers

  protected groupName(g: SearchGroupType): string { return this.i18n.t('search.group.' + g); }
  protected title(h: Pick<SearchHit, 'title' | 'titleEn'>): string { return this.i18n.pick(h.title, h.titleEn ?? undefined); }
  protected code = (h: Pick<SearchHit, 'type'>): boolean => isCodeTitle(h);
  protected tone = statusTone;
  protected statusText(s: string): string { const k = 'search.status.' + s; const v = this.i18n.t(k); return v === k ? s : v; }
  protected iconOf(h: Pick<SearchHit, 'type'>): string { return GROUP_ICON[(h.type + 's') as SearchGroupType] ?? 'search'; }
  protected label(l: PaletteLink): string { return this.i18n.lang() === 'en' ? l.labelEn : l.labelAr; }
  protected more(g: SearchGroupType): string { return this.i18n.t('search.more', { group: this.groupName(g) }); }
}
