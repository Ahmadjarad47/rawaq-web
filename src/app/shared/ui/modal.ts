import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, HostListener, OnDestroy, computed, inject, input, output, viewChild } from '@angular/core';
import { Icon } from './icon';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | 'full';

let openCount = 0;

/**
 * Shared dialog. Head and foot stay fixed, only the body scrolls, so long forms never push the
 * buttons off screen. Sizes sm → full; on phones it becomes a bottom sheet.
 * Opening is a plain CSS animation. Closing: callers just drop the component (`@if`), so on destroy
 * the dialog leaves a short-lived, inert snapshot of itself that plays the exit animation and removes
 * itself. That covers every close path (X, backdrop, Escape, a form's Cancel/Save) with no caller changes.
 */
@Component({
  selector: 'app-modal',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'm-root' },
  template: `
    <div class="m-scrim" (mousedown)="dismissable() && closed.emit()" aria-hidden="true"></div>
    <div #panel class="modal" [class]="'modal m-' + resolvedSize()" role="dialog" aria-modal="true" [attr.aria-label]="heading()" tabindex="-1">
      <header class="modal-head">
        <div class="mh-t"><h2>{{ heading() }}</h2><ng-content select="[sub]" /></div>
        <ng-content select="[head]" />
        <button class="icon-btn m-x" type="button" (click)="closed.emit()" aria-label="close"><app-icon name="close" /></button>
      </header>
      <div class="modal-body"><ng-content /></div>
      <footer class="modal-foot"><ng-content select="[foot]" /></footer>
    </div>`,
})
export class Modal implements AfterViewInit, OnDestroy {
  readonly heading = input.required<string>();
  /** legacy flag: wide === size 'lg' */
  readonly wide = input(false);
  readonly size = input<ModalSize | null>(null);
  /** close when the backdrop is clicked */
  readonly dismissable = input(true);
  readonly closed = output<void>();

  protected readonly resolvedSize = computed<ModalSize>(() => this.size() ?? (this.wide() ? 'lg' : 'md'));
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');
  private returnFocus: Element | null = null;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    if (openCount++ === 0) document.documentElement.classList.add('modal-open');
  }
  ngAfterViewInit(): void {
    this.returnFocus = document.activeElement;
    const p = this.panel().nativeElement;
    const first = p.querySelector<HTMLElement>('.modal-body input:not([type=hidden]), .modal-body select, .modal-body textarea');
    (first ?? p).focus({ preventScroll: true });
  }
  ngOnDestroy(): void {
    playExit(this.host.nativeElement);
    if (--openCount === 0) document.documentElement.classList.remove('modal-open');
    (this.returnFocus as HTMLElement | null)?.focus?.({ preventScroll: true });
  }

  @HostListener('document:keydown.escape', ['$event']) onEsc(e: Event): void {
    // only the top-most dialog reacts; a confirm box on top answers Escape itself
    if (document.querySelector('.confirm-root, app-door-viewer.pseudo-fs')) return;
    const all = document.querySelectorAll('app-modal');
    if (all[all.length - 1] === this.panel().nativeElement.closest('app-modal')) { e.stopPropagation(); this.closed.emit(); }
  }

  /** keep Tab inside the dialog */
  @HostListener('keydown.tab', ['$event']) onTab(e: Event): void {
    const ev = e as KeyboardEvent;
    const f = [...this.panel().nativeElement.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]
      .filter((el) => el.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
    else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
  }
}

/** clone the closing dialog (with its current field values) and let the clone animate out */
function playExit(host: HTMLElement): void {
  if (typeof window === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!host.querySelector('.modal')) return;
  const ghost = host.cloneNode(true) as HTMLElement;
  const src = host.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea');
  ghost.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea').forEach((el, i) => {
    const o = src[i]; if (!o) return;
    if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) el.checked = (o as HTMLInputElement).checked;
    else el.value = o.value;
  });
  // WebGL canvases clone blank: show the last frame if the browser still has it, else hide them
  const cvs = host.querySelectorAll('canvas');
  ghost.querySelectorAll('canvas').forEach((c, i) => {
    try { const img = document.createElement('img'); img.src = cvs[i].toDataURL(); img.className = c.className; img.style.cssText = 'inline-size:100%;block-size:100%;object-fit:cover'; c.replaceWith(img); }
    catch { c.style.visibility = 'hidden'; }
  });
  const body = host.querySelector('.modal-body');
  ghost.classList.add('m-leave'); ghost.setAttribute('aria-hidden', 'true'); ghost.inert = true;
  document.body.appendChild(ghost);
  const gb = ghost.querySelector('.modal-body'); if (gb && body) gb.scrollTop = body.scrollTop;
  let done = false;
  const end = () => { if (!done) { done = true; ghost.remove(); } };
  ghost.querySelector('.modal')?.addEventListener('animationend', end, { once: true });
  setTimeout(end, 450);
}
