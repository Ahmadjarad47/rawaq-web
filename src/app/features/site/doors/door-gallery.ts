import { ChangeDetectionStrategy, Component, ElementRef, computed, input, linkedSignal, viewChildren } from '@angular/core';
import { Lang } from '../../../core/i18n/i18n.service';
import { ProductMediaSet, PublicPhoto, hasOwnPhotos } from '../../../domain/catalog/media';
import { TPipe } from '../../../shared/pipes/t.pipe';

/** what the door page shows for the chosen colour: its photos, or the 3D viewer */
export type DoorStage = 'gallery' | 'viewer';

/**
 * The door page rule (docs/modules/28-product-media.md section 11): the photos when the colour has photos of its own or there are colourless
 * ones; otherwise the 3D viewer straight away (the uploaded model when there is one, else the generated door) in that colour.
 */
export const doorStage = (set: ProductMediaSet | undefined, color: string): DoorStage =>
  hasOwnPhotos(set, color) || !!set?.photos.some((p) => p.color === null) ? 'gallery' : 'viewer';

/**
 * `<app-door-gallery [photos] [lang]>`: the large photo (WebP 480/960/1600 with the JPEG for older browsers) and a strip of thumbnail buttons.
 * One thumbnail is in the tab order at a time; the arrow keys (in the reading direction), Home and End move the selection and the focus.
 * The photos come from the API with their size, so the frame never jumps; nothing here touches the browser before an event (prerender safe).
 */
@Component({
  selector: 'app-door-gallery',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './door-gallery.html',
  styleUrl: './door-gallery.scss',
})
export class DoorGallery {
  /** in the order to show; the first one is shown first */
  readonly photos = input.required<PublicPhoto[]>();
  /** picks the alt text and the arrow direction (Arabic reads right to left) */
  readonly lang = input.required<Lang>();

  /** back to the first photo whenever the list changes (another colour was chosen) */
  protected readonly index = linkedSignal({ source: this.photos, computation: () => 0 });
  protected readonly current = computed<PublicPhoto | undefined>(() => this.photos()[this.index()] ?? this.photos()[0]);
  /** the large photo fills the page's media column: the whole width on phones, a little over half of it beside the details */
  protected readonly sizes = '(max-width: 860px) 100vw, 56vw';
  private readonly thumbs = viewChildren<ElementRef<HTMLButtonElement>>('thumb');

  protected srcset(p: PublicPhoto): string { return `${p.src['480']} 480w, ${p.src['960']} 960w, ${p.src['1600']} 1600w`; }
  protected alt(p: PublicPhoto): string { return this.lang() === 'en' ? p.alt.en : p.alt.ar; }

  protected select(i: number): void { this.index.set(i); }

  protected onKey(ev: KeyboardEvent): void {
    const n = this.photos().length, i = this.index();
    const step = this.lang() === 'ar' ? -1 : 1;
    let next: number;
    switch (ev.key) {
      case 'ArrowRight': next = i + step; break;
      case 'ArrowLeft': next = i - step; break;
      case 'Home': next = 0; break;
      case 'End': next = n - 1; break;
      default: return;
    }
    ev.preventDefault();
    next = (next + n) % n;
    this.index.set(next);
    this.thumbs()[next]?.nativeElement.focus();
  }
}
