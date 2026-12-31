import { CdkDrag, CdkDragDrop, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { permChecker } from '../../../core/auth/can';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { MEDIA_ERR_MESSAGES } from '../../../data/http/product-media.errors';
import { ALBUM_LIMIT, SITE_PHOTO_ACCEPT, SitePhotosApi, sitePhotoErrorText } from '../../../data/http/site-photos.api';
import { SitePhoto } from '../../../domain/site/site-content';
import { Alert, Confirm, MATERIAL_UI, Pill, TPipe } from '../../../shared/ui';
import { SiteProjectsFacade } from './setup.facade';

/** `<app-project-album-editor [projectId]>`: the photos of a saved project. Every change is saved at once (it does not wait for the dialog's save button); the first photo is the cover. */
@Component({
  selector: 'app-project-album-editor',
  imports: [CdkDropList, CdkDrag, Alert, Pill, TPipe, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './project-album-editor.scss',
  template: `
    <h3>{{ 'setup.projects.album' | t }} <small class="muted">{{ photos().length }} / {{ limit }}</small></h3>
    @if (photos().length) { <p class="muted">{{ 'setup.projects.albumHint' | t }}</p> } @else { <app-alert kind="info">{{ 'setup.projects.needPhotos' | t }}</app-alert> }
    <div class="grid" cdkDropList cdkDropListOrientation="mixed" [cdkDropListDisabled]="!canEdit() || busy()" (cdkDropListDropped)="dropped($event)">
      @for (p of photos(); track p.id; let first = $first) {
        <figure cdkDrag>
          <img [src]="p.src['480']" alt="" draggable="false" decoding="async" />
          @if (first) { <app-pill kind="ok">{{ 'setup.projects.cover' | t }}</app-pill> }
          @if (canEdit()) {
            <figcaption>
              @if (!first) { <button matIconButton type="button" [disabled]="busy()" (click)="makeCover(p)" [matTooltip]="'setup.projects.makeCover' | t" [attr.aria-label]="'setup.projects.makeCover' | t"><mat-icon svgIcon="star" /></button> }
              <button matIconButton type="button" [disabled]="busy()" (click)="remove(p)" [matTooltip]="'setup.projects.deletePhoto' | t" [attr.aria-label]="'setup.projects.deletePhoto' | t"><mat-icon svgIcon="trash" /></button>
            </figcaption>
          }
        </figure>
      }
    </div>
    @if (canEdit()) {
      <input #file type="file" hidden multiple [accept]="accept" (change)="picked(file)" />
      <button matButton="outlined" type="button" [disabled]="busy() || photos().length >= limit" (click)="file.click()">
        @if (!progress()) { <mat-icon svgIcon="plus" /> }
        @if (progress(); as u) { {{ u.n }} / {{ u.of }} · {{ 'setup.photos.uploading' | t: { pct: u.pct } }} } @else { {{ 'setup.projects.addPhotos' | t }} }
      </button>
      <p class="muted">{{ 'setup.photos.rules' | t }}</p>
    }`,
})
export class ProjectAlbumEditor {
  readonly projectId = input.required<string>();
  private readonly i18n = inject(I18n);
  private readonly api = inject(SitePhotosApi);
  private readonly facade = inject(SiteProjectsFacade);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  private readonly can = permChecker();
  protected readonly canEdit = computed(() => this.can('setup.edit'));
  protected readonly accept = SITE_PHOTO_ACCEPT;
  protected readonly limit = ALBUM_LIMIT;
  protected readonly photos = computed<SitePhoto[]>(() => this.facade.byId(this.projectId())?.photos ?? []);
  protected readonly busy = signal(false);
  protected readonly progress = signal<{ n: number; of: number; pct: number } | null>(null);

  constructor() { this.i18n.add(MEDIA_ERR_MESSAGES); }

  /** one after the other, in the picked order; a file that fails says why and the rest go on */
  protected async picked(input: HTMLInputElement): Promise<void> {
    const files = [...(input.files ?? [])];
    input.value = '';
    if (!files.length) return;
    const id = this.projectId();
    this.busy.set(true);
    for (const [i, file] of files.entries()) {
      const step = (pct: number): void => this.progress.set({ n: i + 1, of: files.length, pct });
      step(0);
      try {
        const saved = await this.api.upload({ projectId: id }, file, step);
        // the live event may have brought it already
        this.facade.updatePhotos(id, (l) => [...l.filter((x) => x.id !== saved.id), saved]);
      } catch (e) { this.toast.show(`${file.name}: ${sitePhotoErrorText(e, this.i18n)}`, 6000); }
    }
    this.progress.set(null);
    this.busy.set(false);
  }

  protected dropped(e: CdkDragDrop<unknown>): void {
    if (e.previousIndex === e.currentIndex) return;
    const next = [...this.photos()];
    moveItemInArray(next, e.previousIndex, e.currentIndex);
    void this.order(next);
  }
  protected makeCover(p: SitePhoto): void { void this.order([p, ...this.photos().filter((x) => x.id !== p.id)]); }

  private async order(next: SitePhoto[]): Promise<void> {
    const id = this.projectId(), before = this.photos();
    this.facade.updatePhotos(id, () => next);
    await this.run(() => this.api.reorder(id, next.map((p) => p.id)), () => this.facade.updatePhotos(id, () => before));
  }

  protected async remove(p: SitePhoto): Promise<void> {
    if (!(await this.confirm.ask(this.i18n.t('setup.projects.deletePhotoAsk')))) return;
    await this.run(async () => { await this.api.remove(p.id); this.facade.updatePhotos(this.projectId(), (l) => l.filter((x) => x.id !== p.id)); });
  }

  private async run(work: () => Promise<unknown>, undo?: () => void): Promise<void> {
    this.busy.set(true);
    try { await work(); } catch (e) { undo?.(); this.toast.show(sitePhotoErrorText(e, this.i18n), 6000); }
    finally { this.busy.set(false); }
  }
}
