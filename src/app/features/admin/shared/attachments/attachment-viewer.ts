import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { I18n } from '../../../../core/i18n/i18n.service';
import { FilesApi } from '../../../../data/http/files.api';
import { filesErrorText } from '../../../../data/http/files.errors';
import { Attachment, formatBytes, isImage } from '../../../../domain/files/files';
import { Alert, MATERIAL_UI, Modal, TPipe } from '../../../../shared/ui';

/**
 * The large view of an attachment (lightbox) over the page or the dialog it was opened from: the full image (or the PDF in the browser's viewer), previous / next through the
 * images of the same gallery (arrow keys too), the signer of a signature, and download.
 */
@Component({
  selector: 'app-attachment-viewer',
  imports: [...MATERIAL_UI, Alert, DatePipe, Modal, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.arrowleft)': 'step(i18n.dir() === "rtl" ? 1 : -1)', '(document:keydown.arrowright)': 'step(i18n.dir() === "rtl" ? -1 : 1)' },
  template: `
    <app-modal [heading]="current().originalName" size="xl" (closed)="closed.emit()">
      <span sub class="muted">{{ meta() }}</span>
      <div class="stage">
        @if (error()) { <app-alert kind="bad">{{ error() }}</app-alert> }
        @else if (!src()) { <mat-progress-bar mode="indeterminate" /> }
        @else if (image()) { <img [src]="src()" [alt]="current().originalName" [class.sig]="current().kind === 'signature'" /> }
        @else { <iframe [src]="pdfUrl()" [title]="current().originalName"></iframe> }
      </div>
      @if (current().signer; as s) {
        <p class="signer">{{ 'files.signedBy' | t: { role: ('files.role.' + s.role | t), name: s.name } }} · <span dir="ltr">{{ s.signedAt | date: 'yyyy-MM-dd HH:mm' }}</span></p>
      }
      <ng-container foot>
        @if (items().length > 1) {
          <button matIconButton type="button" (click)="step(-1)" [attr.aria-label]="'files.prev' | t"><mat-icon [svgIcon]="i18n.dir() === 'rtl' ? 'chevron-right' : 'chevron-left'" /></button>
          <span class="muted">{{ 'files.of' | t: { i: index() + 1, n: items().length } }}</span>
          <button matIconButton type="button" (click)="step(1)" [attr.aria-label]="'files.next' | t"><mat-icon [svgIcon]="i18n.dir() === 'rtl' ? 'chevron-left' : 'chevron-right'" /></button>
        }
        <span class="grow"></span>
        <button matButton="outlined" type="button" (click)="download()"><mat-icon svgIcon="download" /> {{ 'files.download' | t }}</button>
        <button matButton="filled" type="button" (click)="closed.emit()">{{ 'common.close' | t }}</button>
      </ng-container>
    </app-modal>`,
  styles: [`
    .stage { display: grid; place-items: center; min-height: 50vh; background: var(--bg); border-radius: 12px; overflow: hidden; }
    img { max-width: 100%; max-height: 72vh; object-fit: contain; display: block; }
    img.sig { background: var(--on-dark); padding: 12px; border-radius: 8px; }
    iframe { width: 100%; height: 72vh; border: 0; background: var(--on-dark); }
    .signer { margin: 10px 0 0; color: var(--mut); }
  `],
})
export class AttachmentViewer {
  readonly items = input.required<Attachment[]>();
  readonly start = input.required<string>();
  readonly closed = output<void>();
  protected readonly i18n = inject(I18n);
  private readonly api = inject(FilesApi);
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly index = signal(0);
  protected readonly src = signal<string | null>(null);
  protected readonly error = signal('');
  protected readonly current = computed(() => this.items()[this.index()] ?? this.items()[0]);
  protected readonly image = computed(() => isImage(this.current()));
  protected readonly meta = computed(() => {
    const a = this.current();
    const dims = a.width && a.height ? ` · ${a.width}×${a.height}` : '';
    return formatBytes(a.size) + dims;
  });
  /** the PDF blob URL is ours (made by `URL.createObjectURL`), so it is trusted for the frame */
  protected readonly pdfUrl = computed(() => this.trusted(this.src()));

  constructor() {
    effect(() => { const i = this.items().findIndex((a) => a.id === this.start()); this.index.set(Math.max(0, i)); });
    effect(() => {
      const a = this.current();
      this.src.set(null); this.error.set('');
      this.api.objectUrl(a.id, 'content').then((u) => { if (this.current().id === a.id) this.src.set(u); }, (e) => this.error.set(filesErrorText(e, this.i18n)));
    });
  }

  private trusted(url: string | null): SafeResourceUrl | null { return url ? this.sanitizer.bypassSecurityTrustResourceUrl(url) : null; }

  protected step(d: number): void {
    const n = this.items().length;
    if (n > 1) this.index.set((this.index() + d + n) % n);
  }

  protected download(): void { void this.api.download(this.current()).catch((e) => this.error.set(filesErrorText(e, this.i18n))); }
}
