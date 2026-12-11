import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router } from '@angular/router';
import { TPipe } from '../pipes/t.pipe';
import { LOGO_MARK } from './logo';

/** a page that is not there after this long also gets the centred brand loader (the bar alone shows on every click) */
const OVERLAY_AFTER_MS = 450;

/**
 * Page-change feedback in the house style: a thin charcoal/linen bar creeps across the top on every navigation,
 * and a slow one (a lazy chunk on a phone, a guard waiting on the API) also gets the kufic mark, its pieces lighting
 * up in turn, on a linen card. Browser only; the first navigation is skipped (the prerendered page is already there).
 */
@Component({
  selector: 'app-route-loader',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (bar()) {
      <div class="bar" [class.done]="done()" aria-hidden="true"><i [style.transform]="'scaleX(' + progress() + ')'"></i></div>
    }
    @if (overlay()) {
      <div class="veil" [class.out]="done()">
        <div class="card" role="status" aria-live="polite">
          <svg viewBox="0 0 148 340" width="30" height="69" fill="currentColor" aria-hidden="true" focusable="false">
            @for (p of mark; track $index) {
              <path [attr.d]="p.d" [attr.fill-rule]="p.evenOdd ? 'evenodd' : null" [style.--i]="$index" />
            }
          </svg>
          <span>{{ 'common.loading' | t }}</span>
        </div>
      </div>
    }
  `,
  styles: `
    .bar { position: fixed; inset-block-start: 0; inset-inline: 0; z-index: 9000; block-size: 3px; pointer-events: none; view-transition-name: route-loader; }
    .bar i {
      display: block; block-size: 100%; background: var(--ink); transform-origin: var(--ox) 50%;
      box-shadow: 0 0 10px color-mix(in srgb, var(--ink) 35%, transparent); transition: transform 240ms var(--ease-out);
    }
    .bar.done { opacity: 0; transition: opacity 280ms ease 200ms; }

    .veil {
      position: fixed; inset: 0; z-index: 8999; display: grid; place-items: center; pointer-events: none;
      background: color-mix(in srgb, var(--bg) 55%, transparent); backdrop-filter: blur(3px);
      animation: m-fade var(--d-base) var(--ease-out) both;
    }
    .veil.out { opacity: 0; transition: opacity 200ms ease; }
    .card {
      display: grid; justify-items: center; gap: .9rem; padding: 1.4rem 1.8rem 1.1rem; border-radius: var(--r);
      background: var(--card); color: var(--ink); border: 1px solid var(--line); box-shadow: var(--sh);
      animation: m-scale-in var(--d-base) var(--ease-out) both;
    }
    .card span { font: 500 .82rem / 1 var(--fb); color: var(--mut); letter-spacing: .01em; }
    path { animation: rl-glow 1.3s ease-in-out calc(var(--i) * 130ms) infinite; }
    @keyframes rl-glow { 0%, 100% { opacity: .18; } 40%, 60% { opacity: 1; } }

    @media (prefers-reduced-motion: reduce) {
      .bar i { transition: none; }
      .veil, .card { animation: none; }
      path { animation: none; }
    }
  `,
})
export class RouteLoader {
  protected readonly mark = LOGO_MARK;
  protected readonly bar = signal(false);
  protected readonly overlay = signal(false);
  protected readonly done = signal(false);
  protected readonly progress = signal(0);

  private creep?: ReturnType<typeof setInterval>;
  private overlayTimer?: ReturnType<typeof setTimeout>;
  private hideTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    const sub = inject(Router).events.subscribe((e) => {
      if (e instanceof NavigationStart) {
        if (e.id > 1) this.start();
      } else if (e instanceof NavigationEnd || e instanceof NavigationCancel || e instanceof NavigationError) this.finish();
    });
    inject(DestroyRef).onDestroy(() => {
      sub.unsubscribe();
      this.clear();
    });
  }

  private start(): void {
    this.clear();
    this.done.set(false);
    this.progress.set(0.08);
    this.bar.set(true);
    // eases towards 90% and never gets there: the real end snaps it to 100%
    this.creep = setInterval(() => this.progress.update((p) => p + (0.9 - p) * 0.12), 180);
    this.overlayTimer = setTimeout(() => this.overlay.set(true), OVERLAY_AFTER_MS);
  }

  private finish(): void {
    if (!this.bar()) return;
    this.clear();
    this.progress.set(1);
    this.done.set(true);
    this.hideTimer = setTimeout(() => {
      this.bar.set(false);
      this.overlay.set(false);
      this.done.set(false);
      this.progress.set(0);
    }, 500);
  }

  private clear(): void {
    clearInterval(this.creep);
    clearTimeout(this.overlayTimer);
    clearTimeout(this.hideTimer);
  }
}
