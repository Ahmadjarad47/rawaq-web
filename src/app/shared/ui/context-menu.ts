import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, PLATFORM_ID, computed, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { I18n, Messages } from '../../core/i18n/i18n.service';
import { Theme } from '../../core/theme/theme.service';
import { ICON_PATHS } from './icon';

const IC: Record<string, string> = {
  back: 'M19 12H5M11 6l-6 6 6 6',
  forward: 'M5 12h14M13 6l6 6-6 6',
  reload: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  external: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  up: 'M12 19V5M6 11l6-6 6 6',
  lang: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z',
  cell: 'M3 5h18v14H3zM10 5v14M3 12h18',
  row: 'M3 5h18v14H3zM3 10h18M3 15h18',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
  print: ICON_PATHS['print'],
  sun: ICON_PATHS['sun'],
  moon: ICON_PATHS['moon'],
  site: ICON_PATHS['site'],
  dashboard: ICON_PATHS['dashboard'],
};

const MSG: Messages = {
  ar: {
    'ctx.back': 'رجوع', 'ctx.forward': 'تقدّم', 'ctx.reload': 'تحديث',
    'ctx.copy': 'نسخ النص المحدد', 'ctx.copyCell': 'نسخ قيمة الخلية', 'ctx.copyRow': 'نسخ الصف كاملاً',
    'ctx.openTab': 'فتح الرابط في تبويب جديد', 'ctx.copyLink': 'نسخ عنوان الرابط', 'ctx.openImage': 'فتح الصورة في تبويب جديد',
    'ctx.copyPage': 'نسخ رابط هذه الصفحة', 'ctx.print': 'طباعة الصفحة', 'ctx.top': 'الانتقال لأعلى الصفحة',
    'ctx.dark': 'الوضع الداكن', 'ctx.light': 'الوضع الفاتح', 'ctx.lang': 'English',
    'ctx.dashboard': 'لوحة التحكم', 'ctx.site': 'الموقع العام', 'ctx.home': 'الصفحة الرئيسية',
    'ctx.copied': 'تم النسخ', 'ctx.copyFail': 'تعذّر النسخ', 'ctx.hint': 'كليك يمين لفتح قائمة المتصفح', 'ctx.label': 'قائمة الإجراءات',
  },
  en: {
    'ctx.back': 'Back', 'ctx.forward': 'Forward', 'ctx.reload': 'Reload',
    'ctx.copy': 'Copy selected text', 'ctx.copyCell': 'Copy cell value', 'ctx.copyRow': 'Copy whole row',
    'ctx.openTab': 'Open link in new tab', 'ctx.copyLink': 'Copy link address', 'ctx.openImage': 'Open image in new tab',
    'ctx.copyPage': 'Copy this page link', 'ctx.print': 'Print page', 'ctx.top': 'Scroll to top',
    'ctx.dark': 'Dark mode', 'ctx.light': 'Light mode', 'ctx.lang': 'العربية',
    'ctx.dashboard': 'Dashboard', 'ctx.site': 'Public website', 'ctx.home': 'Home page',
    'ctx.copied': 'Copied', 'ctx.copyFail': 'Could not copy', 'ctx.hint': 'right-click for the browser menu', 'ctx.label': 'Actions menu',
  },
};

interface Item { key: string; icon: string; hint?: string; preview?: string; run: () => void; }

/** Elements that keep the browser's own menu (editing, spell-check, paste). */
const NATIVE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], canvas, video, [data-native-menu]';

/**
 * App-wide custom right-click menu (mouse only; touch long-press and form fields keep the native one,
 * and Shift + right-click always opens the browser menu). Items adapt to what was clicked:
 * selected text, links, images and table cells/rows.
 */
@Component({
  selector: 'app-context-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:contextmenu)': 'onContext($event)',
    '(document:pointerdown)': 'onOutside($event)',
    '(document:wheel)': 'onOutside($event)',
    '(document:keydown.escape)': 'close(true)',
    '(window:resize)': 'close()',
    '(window:blur)': 'close()',
  },
  template: `
    @if (open()) {
      <div #menu class="cm" role="menu" [attr.aria-label]="i18n.t('ctx.label')" [attr.dir]="i18n.dir()"
           [class.ready]="ready()" [style.left.px]="pos().x" [style.top.px]="pos().y"
           [style.transform-origin]="origin()" (keydown)="onKey($event)" (contextmenu)="$event.preventDefault()">
        <div class="nav" role="group">
          <button type="button" role="menuitem" class="nb" [disabled]="!canBack" [attr.aria-label]="i18n.t('ctx.back')" [title]="i18n.t('ctx.back') + '  (Alt+←)'" (click)="act(goBack)">
            <svg viewBox="0 0 24 24" [class.flip]="rtl()"><path [attr.d]="ic['back']" /></svg>
          </button>
          <button type="button" role="menuitem" class="nb" [disabled]="!canForward" [attr.aria-label]="i18n.t('ctx.forward')" [title]="i18n.t('ctx.forward') + '  (Alt+→)'" (click)="act(goForward)">
            <svg viewBox="0 0 24 24" [class.flip]="rtl()"><path [attr.d]="ic['forward']" /></svg>
          </button>
          <button type="button" role="menuitem" class="nb" [attr.aria-label]="i18n.t('ctx.reload')" [title]="i18n.t('ctx.reload') + '  (Ctrl+R)'" (click)="act(reload)">
            <svg viewBox="0 0 24 24"><path [attr.d]="ic['reload']" /></svg>
          </button>
          <span class="brand">{{ i18n.t('brand.name') }}</span>
        </div>
        @for (group of groups(); track $index) {
          <div class="sep" role="separator"></div>
          @for (it of group; track it.key) {
            <button type="button" role="menuitem" class="it" (click)="act(it.run)">
              <svg viewBox="0 0 24 24"><path [attr.d]="ic[it.icon]" /></svg>
              <span class="lbl">
                {{ i18n.t(it.key) }}
                @if (it.preview) { <small class="pv">{{ it.preview }}</small> }
              </span>
              @if (it.hint) { <kbd dir="ltr">{{ it.hint }}</kbd> }
            </button>
          }
        }
        <div class="foot"><kbd dir="ltr">Shift</kbd> + {{ i18n.t('ctx.hint') }}</div>
      </div>
    }
    @if (toast()) { <div class="cm-toast" role="status" aria-live="polite">{{ toast() }}</div> }
  `,
  styles: `
    .cm {
      position: fixed; z-index: 10000; min-inline-size: 248px; max-inline-size: 320px; padding: .35rem;
      background: var(--card); color: var(--ink); border: 1px solid var(--line); border-radius: 14px;
      box-shadow: 0 2px 4px rgba(28,28,26,.06), 0 18px 48px -12px rgba(28,28,26,.32);
      font: 400 .9rem/1.4 var(--fb); user-select: none;
      opacity: 0; transform: scale(.96); transition: opacity .12s ease, transform .14s cubic-bezier(.2,.8,.2,1);
    }
    :host-context([data-theme='dark']) .cm { box-shadow: 0 2px 4px rgba(0,0,0,.4), 0 18px 48px -12px rgba(0,0,0,.7); }
    .cm.ready { opacity: 1; transform: none; }
    svg { inline-size: 17px; block-size: 17px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
    svg.flip { transform: scaleX(-1); }
    .nav { display: flex; align-items: center; gap: .2rem; padding: .15rem .15rem .3rem; }
    .nb {
      display: grid; place-items: center; inline-size: 34px; block-size: 34px; border: 0; border-radius: 9px;
      background: transparent; color: var(--ink2); transition: background .12s, color .12s;
    }
    .nb:hover:not(:disabled), .nb:focus-visible { background: var(--brass-s); color: var(--ink); outline: none; }
    .nb:disabled { opacity: .35; cursor: default; }
    .brand { margin-inline-start: auto; padding-inline: .5rem; font: 600 .72rem/1 var(--fh); color: var(--mut); letter-spacing: .02em; }
    .sep { block-size: 1px; background: var(--line-soft); margin: .3rem .4rem; }
    .it {
      display: flex; align-items: center; gap: .7rem; inline-size: 100%; padding: .5rem .65rem; border: 0; border-radius: 9px;
      background: transparent; color: var(--ink); text-align: start; transition: background .1s;
    }
    .it svg { color: var(--mut); }
    .it:hover, .it:focus-visible { background: var(--brass-s); outline: none; }
    .it:hover svg, .it:focus-visible svg { color: var(--ink); }
    .lbl { flex: 1; display: grid; min-inline-size: 0; }
    .pv { color: var(--mut); font-size: .74rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    kbd { font: 500 .7rem/1 ui-monospace, Consolas, monospace; color: var(--mut); border: 1px solid var(--line); border-radius: 5px; padding: .2rem .35rem; background: var(--th); }
    .foot { margin-top: .3rem; padding: .45rem .65rem .25rem; border-top: 1px solid var(--line-soft); font-size: .7rem; color: var(--mut); }
    .cm-toast {
      position: fixed; z-index: 10001; inset-block-end: 1.5rem; inset-inline-start: 50%; translate: -50% 0;
      background: var(--dark); color: var(--on-dark); padding: .55rem 1.1rem; border-radius: 999px;
      font: 500 .85rem/1.3 var(--fb); box-shadow: var(--sh); animation: cm-in .18s ease;
    }
    :host-context([dir='rtl']) .cm-toast { translate: 50% 0; }
    @keyframes cm-in { from { opacity: 0; transform: translateY(6px); } }
    @media (prefers-reduced-motion: reduce) { .cm, .cm-toast { transition: none; animation: none; } }
    @media print { .cm, .cm-toast { display: none; } }
  `,
})
export class ContextMenu {
  protected readonly i18n = inject(I18n);
  private readonly theme = inject(Theme);
  private readonly router = inject(Router);
  private readonly doc = inject(DOCUMENT);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly menu = viewChild<ElementRef<HTMLElement>>('menu');

  protected readonly ic = IC;
  protected readonly open = signal(false);
  protected readonly ready = signal(false);
  protected readonly pos = signal({ x: 0, y: 0 });
  protected readonly origin = signal('top left');
  protected readonly groups = signal<Item[][]>([]);
  protected readonly toast = signal('');
  protected readonly rtl = computed(() => this.i18n.dir() === 'rtl');
  protected canBack = true;
  protected canForward = true;
  private returnFocus: HTMLElement | null = null;
  private toastTimer?: ReturnType<typeof setTimeout>;

  constructor() { this.i18n.add(MSG); }

  protected onContext(e: MouseEvent): void {
    if (!this.browser || e.defaultPrevented || e.shiftKey) return;
    if ((e as PointerEvent).pointerType === 'touch') return;
    const target = e.target as Element | null;
    if (!target || target.closest(NATIVE)) return;
    if (this.menu()?.nativeElement.contains(target)) { e.preventDefault(); return; }
    e.preventDefault();

    this.returnFocus = this.doc.activeElement as HTMLElement | null;
    this.groups.set(this.buildGroups(target));
    const nav = (globalThis as { navigation?: { canGoBack?: boolean; canGoForward?: boolean } }).navigation;
    this.canBack = nav?.canGoBack ?? history.length > 1;
    this.canForward = nav?.canGoForward ?? true;

    this.ready.set(false);
    this.pos.set({ x: e.clientX, y: e.clientY });
    this.open.set(true);
    requestAnimationFrame(() => this.place(e.clientX, e.clientY));
  }

  /** opens toward the reading direction, flips at the viewport edges */
  private place(x: number, y: number): void {
    const el = this.menu()?.nativeElement;
    if (!el) return;
    const { width: w, height: h } = el.getBoundingClientRect();
    const vw = innerWidth, vh = innerHeight, m = 8;
    let left = this.rtl() ? x - w : x;
    if (left < m) left = Math.min(x, vw - w - m);
    if (left + w > vw - m) left = Math.max(m, x - w);
    let top = y;
    if (top + h > vh - m) top = Math.max(m, y - h);
    this.pos.set({ x: left, y: top });
    this.origin.set(`${left < x ? 'right' : 'left'} ${top < y ? 'bottom' : 'top'}`);
    this.ready.set(true);
    el.querySelector<HTMLElement>('.it')?.focus({ preventScroll: true });
  }

  private buildGroups(t: Element): Item[][] {
    const groups: Item[][] = [];
    const ctx: Item[] = [];

    const sel = this.doc.getSelection()?.toString().trim() ?? '';
    if (sel) ctx.push({ key: 'ctx.copy', icon: 'copy', hint: 'Ctrl+C', preview: clip(sel), run: () => this.copy(sel) });

    const a = t.closest('a[href]') as HTMLAnchorElement | null;
    if (a) {
      const href = a.href;
      ctx.push({ key: 'ctx.openTab', icon: 'external', run: () => window.open(href, '_blank', 'noopener') });
      ctx.push({ key: 'ctx.copyLink', icon: 'link', run: () => this.copy(href) });
    }

    const img = t.closest('img') as HTMLImageElement | null;
    if (img?.currentSrc && !img.currentSrc.startsWith('data:')) {
      const src = img.currentSrc;
      ctx.push({ key: 'ctx.openImage', icon: 'image', run: () => window.open(src, '_blank', 'noopener') });
    }

    const cell = t.closest('td, th') as HTMLTableCellElement | null;
    const cellText = cell?.innerText.replace(/\s+/g, ' ').trim() ?? '';
    if (cell && cellText && !sel) ctx.push({ key: 'ctx.copyCell', icon: 'cell', preview: clip(cellText), run: () => this.copy(cellText) });
    const row = cell?.closest('tr');
    if (row) {
      const rowText = Array.from(row.cells).map((c) => c.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\t');
      if (rowText) ctx.push({ key: 'ctx.copyRow', icon: 'row', run: () => this.copy(rowText) });
    }
    if (ctx.length) groups.push(ctx);

    groups.push([
      { key: 'ctx.copyPage', icon: 'link', run: () => this.copy(location.href) },
      { key: 'ctx.print', icon: 'print', hint: 'Ctrl+P', run: () => setTimeout(() => print(), 60) },
      ...(scrollY > 200 ? [{ key: 'ctx.top', icon: 'up', run: () => scrollTo({ top: 0, behavior: 'smooth' }) } as Item] : []),
    ]);

    const dark = this.theme.mode() === 'dark';
    groups.push([
      { key: dark ? 'ctx.light' : 'ctx.dark', icon: dark ? 'sun' : 'moon', run: () => this.theme.toggle() },
      { key: 'ctx.lang', icon: 'lang', run: () => this.i18n.toggle() },
    ]);

    const inAdmin = this.router.url.startsWith('/admin');
    const go = (url: string) => () => void this.router.navigateByUrl(url);
    groups.push(inAdmin
      ? [
          ...(this.router.url.startsWith('/admin/dashboard') ? [] : [{ key: 'ctx.dashboard', icon: 'dashboard', run: go('/admin/dashboard') }]),
          { key: 'ctx.site', icon: 'site', run: go('/') },
        ]
      : this.router.url === '/' ? [] : [{ key: 'ctx.home', icon: 'site', run: go('/') }]);

    return groups.filter((g) => g.length);
  }

  protected act(run: () => void): void { this.close(); run(); }
  protected readonly goBack = () => history.back();
  protected readonly goForward = () => history.forward();
  protected readonly reload = () => location.reload();

  close(restore = false): void {
    if (!this.open()) return;
    this.open.set(false);
    this.ready.set(false);
    if (restore) this.returnFocus?.focus?.({ preventScroll: true });
    this.returnFocus = null;
  }

  protected onOutside(e: Event): void {
    if (this.open() && !this.menu()?.nativeElement.contains(e.target as Node)) this.close();
  }

  protected onKey(e: KeyboardEvent): void {
    const items = Array.from(this.menu()?.nativeElement.querySelectorAll<HTMLButtonElement>('[role=menuitem]:not(:disabled)') ?? []);
    if (!items.length) return;
    const i = items.indexOf(this.doc.activeElement as HTMLButtonElement);
    const to = (n: number) => { e.preventDefault(); items[(n + items.length) % items.length].focus(); };
    switch (e.key) {
      case 'ArrowDown': to(i + 1); break;
      case 'ArrowUp': to(i - 1); break;
      case 'Home': to(0); break;
      case 'End': to(items.length - 1); break;
      case 'Tab': e.preventDefault(); this.close(true); break;
    }
  }

  private async copy(text: string): Promise<void> {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {
      const ta = this.doc.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0';
      this.doc.body.appendChild(ta); ta.select();
      try { ok = this.doc.execCommand('copy'); } catch { ok = false; }
      ta.remove();
    }
    this.flash(this.i18n.t(ok ? 'ctx.copied' : 'ctx.copyFail'));
  }

  private flash(msg: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set(msg);
    this.toastTimer = setTimeout(() => this.toast.set(''), 1800);
  }
}

const clip = (s: string, n = 42) => (s.length > n ? s.slice(0, n) + '…' : s);
