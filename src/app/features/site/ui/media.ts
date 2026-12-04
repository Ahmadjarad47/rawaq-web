import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { MEDIA } from '../site.media';

/**
 * `<app-media key="family-plain" />` — a manifest image with a fixed aspect ratio (no layout shift), a brass
 * gradient while loading, and an empty (still dignified) frame if the file is missing.
 */
const RESPONSIVE_WIDTHS = [800, 1400];

@Component({
  selector: 'app-media',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[style.aspect-ratio]': 'ratio()', '[class.loaded]': 'loaded()', '[class.missing]': 'failed()' },
  template: `
    @if (def(); as d) {
      @if (!failed()) {
        <img [src]="d.src" [attr.srcset]="srcset()" [attr.sizes]="srcset() ? sizes() : null" [width]="d.w" [height]="d.h" [alt]="alt()" [attr.loading]="eager() ? 'eager' : 'lazy'"
             [attr.fetchpriority]="eager() ? 'high' : null" decoding="async" (load)="loaded.set(true)" (error)="failed.set(true)" />
      }
    }
  `,
  styles: [`
    :host { display: block; position: relative; overflow: hidden; inline-size: 100%;
      background: radial-gradient(120% 90% at 30% 20%, rgba(216,179,110,.22), transparent 60%), linear-gradient(160deg, #1d1a14, #0e0f0b); }
    img { position: absolute; inset: 0; inline-size: 100%; block-size: 100%; object-fit: cover; opacity: 0; transition: opacity .6s var(--ease-out, ease); }
    :host(.loaded) img { opacity: 1; }
  `],
})
export class Media {
  readonly key = input.required<string>();
  readonly eager = input(false);
  /** `sizes` attribute for the responsive srcset (rendered width of the image across breakpoints). */
  readonly sizes = input('100vw');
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
  protected readonly ratio = computed(() => { const d = this.def(); return d ? `${d.w} / ${d.h}` : null; });
  protected readonly alt = computed(() => { const d = this.def(); return d ? this.i18n.pick(d.alt.ar, d.alt.en) : ''; });
}
