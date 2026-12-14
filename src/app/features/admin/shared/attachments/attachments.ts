import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { permChecker } from '../../../../core/auth/can';
import { I18n } from '../../../../core/i18n/i18n.service';
import { Toast } from '../../../../core/toast.service';
import { DATA_MODE } from '../../../../data/data.config';
import { FilesApi } from '../../../../data/http/files.api';
import { filesErrorText } from '../../../../data/http/files.errors';
import {
  Attachment, AttachmentKind, AttachmentOwnerType, DOCUMENT_ACCEPT, PHOTO_ACCEPT, SIGNABLE, SignerRole, acceptsFile, formatBytes, isPdf, maxBytesFor, ownerModule, sortAttachments,
} from '../../../../domain/files/files';
import { PermKey } from '../../../../domain/users/user';
import { Confirm, MATERIAL_UI, TPipe } from '../../../../shared/ui';
import { shrinkImage } from '../../../../shared/util/image-shrink';
import { AttachmentViewer } from './attachment-viewer';
import { registerFilesI18n } from './attachments.i18n';
import { SignatureDialog } from './signature-dialog';

const HTTP = DATA_MODE === 'http';

/** one file on its way up */
interface Upload { key: number; name: string; pct: number; phase: 'preparing' | 'uploading' | 'failed'; error?: string; file: File; kind: 'photo' | 'document' }

/**
 * `<app-attachments>` (spec 15 section 11): the photos, documents and signatures of one record. Thumbnails in a grid (PDF as an icon), upload by button (several at once), by the phone
 * camera or by drag and drop, a progress bar per file, the large viewer with previous / next, delete with a confirmation, and the signature dialog when signatures are asked for.
 * The permission is the owner's (orders.edit for an order…; deleting a signature needs the owner's delete permission); the server checks it again. Reloads by itself when a `files`
 * live event names its owner.
 */
@Component({
  selector: 'app-attachments',
  imports: [...MATERIAL_UI, AttachmentViewer, DatePipe, SignatureDialog, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './attachments.html',
  styleUrl: './attachments.scss',
})
export class Attachments {
  readonly ownerType = input.required<AttachmentOwnerType>();
  readonly ownerId = input.required<string>();
  /** what may be added here; signatures need an owner that can be signed (job, service-ticket, order, survey) */
  readonly kinds = input<AttachmentKind[]>(['photo', 'document']);
  readonly heading = input<string>('');
  /** no add or delete even with the permission (a closed record) */
  readonly readonly = input(false);
  /** a smaller grid without the heading row (a survey opening, a dialog) */
  readonly compact = input(false);
  /** the name the signature dialog starts with (the customer of the order) */
  readonly signerName = input('');
  readonly signerRole = input<SignerRole>('customer');
  /** the live attachments after every load or change (a job dialog watches for the customer's signature) */
  readonly changed = output<Attachment[]>();

  protected readonly i18n = inject(I18n);
  private readonly api = inject(FilesApi);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  private readonly can = permChecker();
  protected readonly http = HTTP;
  protected readonly photoAccept = PHOTO_ACCEPT;
  protected readonly documentAccept = DOCUMENT_ACCEPT;
  protected readonly formatBytes = formatBytes;
  protected readonly isPdf = isPdf;

  protected readonly items = signal<Attachment[]>([]);
  protected readonly thumbs = signal<Record<string, string>>({});
  protected readonly uploads = signal<Upload[]>([]);
  protected readonly loading = signal(false);
  protected readonly loadError = signal('');
  protected readonly dragOver = signal(false);
  protected readonly viewing = signal<string | null>(null);
  protected readonly signing = signal(false);
  private seq = 0;
  private loadSeq = 0;

  private readonly photoInput = viewChild<ElementRef<HTMLInputElement>>('photoInput');
  private readonly cameraInput = viewChild<ElementRef<HTMLInputElement>>('cameraInput');
  private readonly documentInput = viewChild<ElementRef<HTMLInputElement>>('documentInput');

  protected readonly module = computed(() => ownerModule(this.ownerType()));
  protected readonly canWrite = computed(() => HTTP && !this.readonly() && this.can((this.module() + '.edit') as PermKey));
  protected readonly canPhoto = computed(() => this.canWrite() && this.kinds().includes('photo'));
  protected readonly canDocument = computed(() => this.canWrite() && this.kinds().includes('document'));
  protected readonly canSign = computed(() => this.canWrite() && this.kinds().includes('signature') && SIGNABLE.includes(this.ownerType()));
  /** the files shown: the kinds of this gallery, photos then documents then signatures */
  protected readonly visible = computed(() => sortAttachments(this.items().filter((a) => a.ownerId === this.ownerId() && this.kinds().includes(a.kind))));
  protected readonly viewerItems = computed(() => this.visible());
  /** a phone or tablet (a coarse pointer): offer the camera button */
  protected readonly touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

  constructor() {
    registerFilesI18n();
    effect(() => {
      const type = this.ownerType(), id = this.ownerId();
      untracked(() => void this.load(type, id));
    });
    const sub = this.api.changed$.subscribe((ids) => { if (ids.includes(this.ownerId())) void this.load(this.ownerType(), this.ownerId()); });
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }

  private async load(type: AttachmentOwnerType, id: string): Promise<void> {
    if (!HTTP || !id) { this.items.set([]); return; }
    const n = ++this.loadSeq;
    this.loading.set(true);
    try {
      const list = await this.api.list({ type, id });
      if (n !== this.loadSeq) return;
      this.items.set(list);
      this.loadError.set('');
      this.changed.emit(list);
      this.fetchThumbs(list);
    } catch (e) {
      if (n === this.loadSeq) this.loadError.set(filesErrorText(e, this.i18n));
    } finally {
      if (n === this.loadSeq) this.loading.set(false);
    }
  }

  private fetchThumbs(list: Attachment[]): void {
    for (const a of list) {
      if (!a.hasThumbnail || this.thumbs()[a.id]) continue;
      this.api.objectUrl(a.id, 'thumbnail').then((u) => this.thumbs.update((t) => ({ ...t, [a.id]: u })), () => undefined);
    }
  }

  // ---- adding ----
  protected pick(which: 'photo' | 'camera' | 'document'): void {
    const input = which === 'photo' ? this.photoInput() : which === 'camera' ? this.cameraInput() : this.documentInput();
    input?.nativeElement.click();
  }

  protected picked(e: Event, kind: 'photo' | 'document'): void {
    const el = e.target as HTMLInputElement;
    const files = Array.from(el.files ?? []);
    el.value = '';
    this.enqueue(files, kind);
  }

  protected onDragOver(e: DragEvent): void {
    if (!this.canPhoto() && !this.canDocument()) return;
    e.preventDefault();
    this.dragOver.set(true);
  }

  protected onDrop(e: DragEvent): void {
    if (!this.canPhoto() && !this.canDocument()) return;
    e.preventDefault();
    this.dragOver.set(false);
    const files = Array.from(e.dataTransfer?.files ?? []);
    // a PDF goes as a document; an image as a photo (as a document when this gallery takes no photos)
    for (const f of files) this.enqueue([f], acceptsFile('photo', f) && this.canPhoto() ? 'photo' : 'document');
  }

  private enqueue(files: File[], kind: 'photo' | 'document'): void {
    for (const file of files) {
      if (!acceptsFile(kind, file) && !(kind === 'photo' && /hei[cf]$/i.test(file.name))) {
        this.toast.show(this.i18n.t('files.typeSkipped', { name: file.name }), 4000);
        continue;
      }
      const u: Upload = { key: ++this.seq, name: file.name, pct: 0, phase: 'preparing', file, kind };
      this.uploads.update((l) => [...l, u]);
      void this.send(u);
    }
  }

  private patchUpload(key: number, p: Partial<Upload>): void { this.uploads.update((l) => l.map((u) => (u.key === key ? { ...u, ...p } : u))); }

  private async send(u: Upload): Promise<void> {
    try {
      const prepared = u.file.type === 'application/pdf' ? { blob: u.file as Blob, name: u.file.name } : await shrinkImage(u.file);
      const max = maxBytesFor(u.kind);
      if (prepared.blob.size > max) throw new Error(this.i18n.t('files.sizeSkipped', { name: u.name, max: formatBytes(max) }));
      this.patchUpload(u.key, { phase: 'uploading', pct: 0 });
      const saved = await this.api.upload({ type: this.ownerType(), id: this.ownerId() }, u.kind, prepared.blob, prepared.name, (pct) => this.patchUpload(u.key, { pct }));
      this.uploads.update((l) => l.filter((x) => x.key !== u.key));
      this.items.update((l) => [...l.filter((a) => a.id !== saved.id), saved]);
      this.changed.emit(this.items());
      this.fetchThumbs([saved]);
    } catch (e) {
      this.patchUpload(u.key, { phase: 'failed', error: e instanceof Error && !('status' in e) ? e.message : filesErrorText(e, this.i18n) });
    }
  }

  protected retry(u: Upload): void { this.patchUpload(u.key, { phase: 'preparing', error: undefined, pct: 0 }); void this.send(u); }
  protected dismiss(u: Upload): void { this.uploads.update((l) => l.filter((x) => x.key !== u.key)); }

  // ---- viewing and deleting ----
  protected open(a: Attachment): void { this.viewing.set(a.id); }

  protected canDelete(a: Attachment): boolean {
    if (!HTTP || this.readonly()) return false;
    return a.kind === 'signature' ? this.can((this.module() + '.delete') as PermKey) : this.can((this.module() + '.edit') as PermKey);
  }

  protected async remove(a: Attachment): Promise<void> {
    if (!(await this.confirm.ask(this.i18n.t('files.confirmDelete', { name: a.originalName })))) return;
    try {
      await this.api.remove(a);
      this.items.update((l) => l.filter((x) => x.id !== a.id));
      this.changed.emit(this.items());
      this.toast.show(this.i18n.t('files.deleted'));
    } catch (e) {
      this.toast.show(filesErrorText(e, this.i18n), 4000);
      void this.load(this.ownerType(), this.ownerId());
    }
  }

  protected onSigned(a: Attachment): void {
    this.signing.set(false);
    this.items.update((l) => [...l, a]);
    this.changed.emit(this.items());
    this.fetchThumbs([a]);
    this.toast.show(this.i18n.t('files.signed'));
  }

  protected uploaderText(a: Attachment): string {
    return a.source === 'public' ? this.i18n.t('files.byCustomer') : a.uploadedByName ? this.i18n.t('files.by', { name: a.uploadedByName }) : '';
  }
}
