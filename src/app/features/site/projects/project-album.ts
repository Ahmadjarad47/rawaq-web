import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, inject, input, output, viewChild } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { PublicPhoto } from '../../../domain/catalog/media';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { DoorGallery } from '../doors/door-gallery';
import { SiteProject } from '../site.data';

/** `<app-project-album [project] (closed)>`: the photos of one delivered project in a full-screen native dialog (Escape, the button or a click outside closes it). */
@Component({
  selector: 'app-project-album',
  imports: [DoorGallery, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './project-album.scss',
  template: `
    <dialog #box class="night" [attr.aria-label]="name()" (close)="closed.emit()" (click)="outside($event)">
      <div class="in">
        <header><h2>{{ name() }}</h2><button class="x" type="button" (click)="box.close()" [attr.aria-label]="'site.proj.close' | t">✕</button></header>
        <app-door-gallery [photos]="photos()" [lang]="i18n.lang()" />
      </div>
    </dialog>`,
})
export class ProjectAlbum {
  readonly project = input.required<SiteProject>();
  readonly closed = output<void>();
  protected readonly i18n = inject(I18n);
  private readonly box = viewChild.required<ElementRef<HTMLDialogElement>>('box');
  protected readonly name = computed(() => this.i18n.pick(this.project().ar, this.project().en));
  protected readonly photos = computed(() => {
    const { ar, en, photos } = this.project();
    return (photos ?? []).map((p): PublicPhoto => ({ ...p, color: null, alt: { ar, en } }));
  });

  constructor() { afterNextRender(() => this.box().nativeElement.showModal()); }

  protected outside(e: Event): void { if (e.target === this.box().nativeElement) this.box().nativeElement.close(); }
}
