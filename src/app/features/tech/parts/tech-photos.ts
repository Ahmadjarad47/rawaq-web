import { ChangeDetectionStrategy, Component, effect, inject, input, signal, untracked } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { shrinkImage } from '../../../shared/util/image-shrink';
import { Icon } from '../../../shared/ui/icon';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { TechData } from '../data/tech-data';
import { TechToast } from '../ui/tech-ui';

interface Thumb { id: string; url: string | null }

/**
 * The photos of a job or a visit (spec 17 section 11): a camera button (`capture="environment"`, the photo is made smaller in the browser and queued, so it works without network)
 * and the thumbnails of what the server has (they need the network; the list itself is cached). Uploads go to the part 15 endpoints through the queue.
 */
@Component({
  selector: 'app-tech-photos',
  imports: [Icon, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="t-sec"><h2>{{ 'tech.photos.title' | t }}</h2><span class="t-muted">{{ count() }}</span></div>
    <div class="t-card">
      @if (canAdd()) {
        <label class="t-btn block cam">
          <app-icon name="camera" [size]="20" />{{ 'tech.photos.take' | t }}
          <input type="file" accept="image/*" capture="environment" multiple (change)="picked($event)" />
        </label>
      }
      @if (queued() > 0) { <p class="t-muted">{{ 'tech.queue' | t: { n: queued() } }}</p> }
      @if (thumbs().length) {
        <div class="grid">
          @for (p of thumbs(); track p.id) {
            @if (p.url) { <img [src]="p.url" alt="" loading="lazy" /> } @else { <span class="ph"><app-icon name="image" [size]="22" /></span> }
          }
        </div>
      } @else if (!queued()) {
        <p class="t-muted">{{ (offline() && count() ? 'tech.photos.offlineThumbs' : 'tech.photos.none') | t }}</p>
      }
    </div>`,
  styles: `
    .cam { position: relative; overflow: hidden; margin-bottom: 10px; }
    .cam input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: 6px; }
    img, .ph { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 8px; background: var(--th); display: grid; place-items: center; color: var(--mut); }
  `,
})
export class TechPhotos {
  private readonly data = inject(TechData);
  private readonly toast = inject(TechToast);
  private readonly i18n = inject(I18n);
  readonly ownerType = input.required<'job' | 'service-ticket'>();
  readonly ownerId = input.required<string>();
  readonly canAdd = input(false);
  /** the server's count (from the job or the visit) */
  readonly count = input(0);
  /** photos still in the queue */
  readonly queued = input(0);
  protected readonly thumbs = signal<Thumb[]>([]);
  protected readonly offline = signal(false);

  constructor() {
    effect(() => {
      const [type, id] = [this.ownerType(), this.ownerId()];
      this.data.sync.revision();
      untracked(() => void this.load(type, id));
    });
  }

  private async load(type: 'job' | 'service-ticket', id: string): Promise<void> {
    const r = await this.data.photos(type, id);
    this.offline.set(!r.fresh);
    const list = (r.value ?? []).filter((a) => a.kind === 'photo');
    this.thumbs.set(list.map((a) => ({ id: a.id, url: null })));
    if (!r.fresh) return;
    for (const a of list) {
      if (!a.hasThumbnail) continue;
      try {
        const url = await this.data.thumbnail(a.id);
        this.thumbs.update((t) => t.map((x) => (x.id === a.id ? { ...x, url } : x)));
      } catch { /* the placeholder stays */ }
    }
  }

  protected async picked(e: Event): Promise<void> {
    const el = e.target as HTMLInputElement;
    const files = [...(el.files ?? [])];
    el.value = '';
    for (const f of files) {
      const p = await shrinkImage(f);
      await this.data.addPhoto(this.ownerType(), this.ownerId(), p.blob, p.name);
    }
    if (files.length) this.toast.show(this.i18n.t('tech.photos.queued'));
  }
}
