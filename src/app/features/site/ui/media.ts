import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { LOGO_MARK } from '../../../shared/ui/logo';
import { MEDIA } from '../site.media';

/**
 * `<app-media key="family-plain" />` — a manifest image with a fixed aspect ratio (no layout shift), a flat charcoal
 * gradient while loading, and a branded placeholder (the kufic mark on charcoal) when the key is unknown or the file is missing.
 * `ratio` (e.g. "3 / 4") overrides the manifest's aspect ratio, so cards in one grid keep the same shape whatever image they show.
 */
const RESPONSIVE_WIDTHS = [800, 1400];

@Component({
  selector: 'app-media',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[style.aspect-ratio]': 'aspect()', '[class.loaded]': 'loaded()', '[class.missing]': '!def() || failed()' },
  template: `
    @if (def(); as d) {
      @if (!failed()) {
        <img [src]="d.src" [attr.srcset]="srcset()" [attr.sizes]="srcset() ? sizes() : null" [width]="d.w" [height]="d.h" [alt]="alt()" [attr.loading]="eager() ? 'eager' : 'lazy'"
             [attr.fetchpriority]="eager() ? 'high' : null" decoding="async" (load)="loaded.set(true)" (error)="failed.set(true)" />
      }
    }
    @if (!def() || failed()) {
      <svg class="ph" viewBox="0 0 148 340" fill="currentColor" aria-hidden="true" focusable="false">
        @for (p of mark; track $index) { <path [attr.d]="p.d" [attr.fill-rule]="p.evenOdd ? 'evenodd' : null" /> }
      </svg>
    }
  `,
  styles: [`
    :host { display: block; position: relative; overflow: hidden; inline-size: 100%;
      background: var(--n1, #1C1C1A); }
    img { position: absolute; inset: 0; inline-size: 100%; block-size: 100%; object-fit: cover; opacity: 0; transition: opacity .6s var(--ease-out, ease); }
    :host(.loaded) img { opacity: 1; }
    :host(.missing) { background: linear-gradient(160deg, #2A2A27, var(--n1, #1C1C1A)); color: #F2EDE4; }
    .ph { position: absolute; inset: 0; margin: auto; block-size: 34%; inline-size: auto; opacity: .16; }
  `],
})
export class Media {
  readonly key = input.required<string>();
  readonly eager = input(false);
  /** `sizes` attribute for the responsive srcset (rendered width of the image across breakpoints). */
  readonly sizes = input('100vw');
  /** CSS aspect-ratio for the frame; defaults to the image's own (or 4 / 3 for the placeholder) */
  readonly ratio = input<string>();
  protected readonly mark = LOGO_MARK;
  private readonly i18n = inject(I18n);
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);
  protected readonly def = computed(() => MEDIA[this.key()]);
  /** 800w / 1400w variants (see tools/resize-renders.mjs) that are narrower than the original, plus the original. */
  protected readonly srcset = computed(() => {
    const d = this.def();
    if (!d) return null;
    const base = d.src.replace(/\.webp$/, '');
    const parts = RESPONSIVE_WIDTHS.filter(w => w < d.w).map(w => `${base}-${w}.webp ${w}w`);
    return parts.length ? [...parts, `${d.src} ${d.w}w`].join(', ') : null;
  });
  protected readonly aspect = computed(() => { const d = this.def(); return this.ratio() ?? (d ? `${d.w} / ${d.h}` : '4 / 3'); });
  protected readonly alt = computed(() => { const d = this.def(); return d ? this.i18n.pick(d.alt.ar, d.alt.en) : ''; });
}
