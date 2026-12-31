import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { permChecker } from '../../../core/auth/can';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { MasterDataApi } from '../../../data/http/masterdata.api';
import { MEDIA_ERR_MESSAGES } from '../../../data/http/product-media.errors';
import { SITE_PHOTO_ACCEPT, SitePhotoItem, SitePhotosApi, sitePhotoErrorText } from '../../../data/http/site-photos.api';
import { applySiteContent } from '../../../domain/site/site-content';
import { Alert, Confirm, MATERIAL_UI, PageHead, Pill, TPipe } from '../../../shared/ui';
import { MEDIA, SITE_SLOTS, SiteSlot } from '../../site/site.media';
import { MESSAGES } from './setup.i18n';

/** The pictures of the home page: each place shows the uploaded photo, or the built-in picture it falls back to. */
@Component({
  selector: 'app-photos-setup-page',
  imports: [PageHead, Pill, Alert, TPipe, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './photos.page.scss',
  template: `
    <div class="stack">
      <app-page-head [title]="'setup.nav.photos' | t" [sub]="'setup.photos.sub' | t" />
      @if (!canEdit()) { <app-alert kind="info">{{ 'setup.photos.readonly' | t }}</app-alert> }
      @if (error()) { <app-alert kind="bad">{{ error() }}</app-alert> }
      <p class="muted">{{ 'setup.photos.rules' | t }} {{ 'setup.photos.productsNote' | t }}</p>
      @for (g of groups; track g.key) {
        <section class="page">
          <h2>{{ g.key | t }}</h2>
          <ul class="slots" [class.tall]="g.tall">
            @for (s of g.slots; track s.slot) {
              <li>
                <div class="frame" [class.wide]="s.shape === 'wide'" [class.square]="s.shape === 'square'">
                  <img [src]="photos()[s.slot]?.src?.['960'] ?? '/' + media[s.key].src" [alt]="label(s)" loading="lazy" decoding="async" />
                </div>
                <div class="line">
                  <b>{{ label(s) }}</b>
                  @if (loaded()) { <app-pill [kind]="photos()[s.slot] ? 'ok' : 'neutral'">{{ (photos()[s.slot] ? 'setup.photos.yours' : 'setup.photos.builtIn') | t }}</app-pill> }
                </div>
                <small class="muted">{{ 'setup.photos.hint.' + s.shape | t }}</small>
                @if (canEdit() && loaded()) {
                  <div class="acts">
                    <input #file type="file" hidden [accept]="accept" (change)="picked(s, file)" />
                    <button matButton="outlined" type="button" [disabled]="busy()[s.slot] !== undefined" (click)="file.click()">
                      @if (busy()[s.slot] !== undefined) { {{ 'setup.photos.uploading' | t: { pct: busy()[s.slot] ?? 0 } }} }
                      @else { {{ (photos()[s.slot] ? 'setup.photos.change' : 'setup.photos.upload') | t }} }
                    </button>
                    @if (photos()[s.slot]; as p) { <button matButton="text" type="button" [disabled]="busy()[s.slot] !== undefined" (click)="reset(p)">{{ 'setup.photos.reset' | t }}</button> }
                  </div>
                }
              </li>
            }
          </ul>
        </section>
      }
    </div>`,
})
export default class PhotosSetupPage {
  private readonly i18n = inject(I18n);
  private readonly api = inject(SitePhotosApi);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  private readonly can = permChecker();
  protected readonly canEdit = computed(() => this.can('setup.edit'));
  protected readonly accept = SITE_PHOTO_ACCEPT;
  protected readonly media = MEDIA;
  protected readonly groups = [
    { key: 'setup.photos.home', tall: false, slots: SITE_SLOTS.filter((s) => s.shape !== 'tall') },
    { key: 'setup.photos.families', tall: true, slots: SITE_SLOTS.filter((s) => s.shape === 'tall') },
  ];
  protected readonly photos = signal<Partial<Record<string, SitePhotoItem>>>({});
  protected readonly loaded = signal(false);
  protected readonly error = signal('');
  /** the upload progress per place, 0..100 */
  protected readonly busy = signal<Partial<Record<string, number>>>({});

  constructor() {
    this.i18n.add(MESSAGES);
    this.i18n.add(MEDIA_ERR_MESSAGES);
    inject(MasterDataApi).sitePhotos().then(
      (l) => { this.photos.set(Object.fromEntries(l.filter((p) => p.slot).map((p) => [p.slot, p]))); this.loaded.set(true); },
      (e: unknown) => this.error.set(sitePhotoErrorText(e, this.i18n)));
  }

  protected label(s: SiteSlot): string { return this.i18n.t(s.slot.startsWith('family-') ? s.slot.replace('family-', 'family.') : 'setup.photos.slot.' + s.slot); }

  protected async picked(s: SiteSlot, input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = ''; // the same file can be picked again after a failure
    if (!file) return;
    const progress = (pct: number): void => this.busy.update((b) => ({ ...b, [s.slot]: pct }));
    progress(0);
    try {
      this.store(s.slot, await this.api.upload({ slot: s.slot }, file, progress));
      this.toast.show(this.i18n.t('setup.photos.saved'));
    } catch (e) { this.toast.show(sitePhotoErrorText(e, this.i18n), 6000); }
    finally { this.busy.update(({ [s.slot]: _, ...rest }) => rest); }
  }

  protected async reset(p: SitePhotoItem): Promise<void> {
    if (!(await this.confirm.ask(this.i18n.t('setup.photos.resetAsk')))) return;
    try { await this.api.remove(p.id); } catch (e) { this.toast.show(sitePhotoErrorText(e, this.i18n), 6000); return; }
    this.store(p.slot!, undefined);
    this.toast.show(this.i18n.t('setup.photos.removed'));
  }

  /** also publishes to the site pages of this tab ("open the website" from the dashboard shows it at once) */
  private store(slot: string, photo: SitePhotoItem | undefined): void {
    this.photos.update(({ [slot]: _, ...rest }) => (photo ? { ...rest, [slot]: photo } : rest));
    applySiteContent({ photos: Object.fromEntries(Object.entries(this.photos()).flatMap(([k, v]) => (v ? [[k, v]] : []))) });
  }
}
