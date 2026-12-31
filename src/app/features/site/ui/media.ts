import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { LOGO_MARK } from '../../../shared/ui/logo';
import { SitePhoto, sitePhoto } from '../site.data';
import { MEDIA, SITE_SLOTS } from '../site.media';

/**
 * `<app-media key="family-plain" />` — a manifest image with a fixed aspect ratio (no layout shift), a flat charcoal
 * gradient while loading, and a branded placeholder (the kufic mark on charcoal) when the key is unknown or the file is missing.
 * A photo uploaded in the dashboard wins over the manifest: `photo` when given (a project's cover), else the one of the key's place (`SITE_SLOTS`);
 * the frame keeps the manifest's shape. `ratio` (e.g. "3 / 4") overrides the manifest's aspect ratio, so cards in one grid keep the same shape whatever image they show.
 */
const RESPONSIVE_WIDTHS = [800, 1400];
/** the uploaded variants are scaled by their longest side and never up: the real width of each, for `srcset` */
export const photoSrcset = (p: SitePhoto): string =>
  ([480, 960, 1600] as const).map((side) => `${p.src[`${side}`]} ${Math.round(p.width * Math.min(1, side / Math.max(p.width, p.height)))}w`).join(', ');
interface Shown { src: string; srcset: string | null; w: number; h: number }

@Component({
  selector: 'app-media',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[style.aspect-ratio]': 'aspect()', '[class.loaded]': 'loaded()', '[class.missing]': '!shown() || failed()' },
  template: `
    @if (shown(); as d) {
      @if (!failed()) {
        <img [src]="d.src" [attr.srcset]="d.srcset" [attr.sizes]="d.srcset ? sizes() : null" [width]="d.w" [height]="d.h" [alt]="altText()" [attr.loading]="eager() ? 'eager' : 'lazy'"
             [attr.fetchpriority]="eager() ? 'high' : null" decoding="async" (load)="loaded.set(true)" (error)="failed.set(true)" />
      }
    }
    @if (!shown() || failed()) {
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
  readonly photo = input<SitePhoto>();
  /** replaces the picture's own alternative text */
  readonly alt = input<string>();
  protected readonly mark = LOGO_MARK;
  private readonly i18n = inject(I18n);
  private readonly def = computed(() => MEDIA[this.key()]);
  private readonly slot = computed(() => SITE_SLOTS.find((s) => s.key === this.key()));
  private readonly uploaded = computed(() => this.photo() ?? sitePhoto(this.slot()?.slot ?? ''));
  protected readonly shown = computed<Shown | null>(() => {
    const p = this.uploaded(), d = this.def();
    if (p) return { src: p.src.jpg, srcset: photoSrcset(p), w: p.width, h: p.height };
    return d ? { src: d.src, srcset: this.srcset(), w: d.w, h: d.h } : null;
  });
  /** start again when the picture itself changes (a new upload replaced it), not when the same one is published again */
  private readonly src = computed(() => this.shown()?.src);
  protected readonly loaded = linkedSignal({ source: this.src, computation: () => false });
  protected readonly failed = linkedSignal({ source: this.src, computation: () => false });
  /** 800w / 1400w variants (see tools/resize-renders.mjs) that are narrower than the original, plus the original. */
  private readonly srcset = computed(() => {
    const d = this.def();
    if (!d) return null;
    const base = d.src.replace(/\.webp$/, '');
    const parts = RESPONSIVE_WIDTHS.filter(w => w < d.w).map(w => `${base}-${w}.webp ${w}w`);
    return parts.length ? [...parts, `${d.src} ${d.w}w`].join(', ') : null;
  });
  protected readonly aspect = computed(() => { const d = this.def(); return this.ratio() ?? (d ? `${d.w} / ${d.h}` : '4 / 3'); });
  protected readonly altText = computed(() => {
    const own = this.alt();
    if (own !== undefined) return own;
    const a = (this.uploaded() && this.slot()?.alt) || this.def()?.alt;
    return a ? this.i18n.pick(a.ar, a.en) : '';
  });
}
