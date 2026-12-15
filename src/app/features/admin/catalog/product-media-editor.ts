import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { DATA_MODE } from '../../../data/data.config';
import { ApiError } from '../../../data/http/api-client';
import { MediaChanges, ProductMediaApi } from '../../../data/http/product-media.api';
import { mediaErrorText } from '../../../data/http/product-media.errors';
import { MediaItem, MediaKind } from '../../../domain/catalog/media';
import { formatBytes } from '../../../domain/files/files';
import { Alert, Confirm, MATERIAL_UI, TPipe } from '../../../shared/ui';
import { shrinkImage } from '../../../shared/util/image-shrink';
import { registerCatalogMediaI18n } from './catalog.i18n';

const HTTP = DATA_MODE === 'http';
const MB = 1024 * 1024;
/** the server's limits (spec 28 decision 4), checked here too so a file that cannot pass is never sent */
const MAX_BYTES: Record<MediaKind, number> = { photo: 15 * MB, model: 25 * MB };
const PHOTO_LIMIT = 12;
/** HEIC/HEIF is turned into JPEG by `shrinkImage` before the upload (the server takes JPEG, PNG and WebP) */
const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif';
const MODEL_ACCEPT = '.glb,model/gltf-binary';
const isPhotoFile = (f: File): boolean => /^image\/(jpeg|png|webp|hei[cf])$/i.test(f.type) || /\.(jpe?g|png|webp|hei[cf])$/i.test(f.name);
const isModelFile = (f: File): boolean => /\.glb$/i.test(f.name);

/** a file on its way up: queued while the product is new, then prepared (a photo shrunk, HEIC made JPEG) and uploaded */
interface Pending { key: number; kind: MediaKind; file: File; preview: string | null; phase: 'queued' | 'preparing' | 'uploading' | 'failed'; pct: number; error?: string }

/** the GLB in the preview: a picked file (`own`: revoked when replaced) or the uploaded one; `key` is `local:<pending key>`, then the media id once uploaded */
interface ModelSource { key: string; url: string; own: boolean }

/** what the product dialog's live 3D view shows instead of the generated door */
export interface ModelPreview { url: string; tint: string | null }

/** a colour a photo may take: `saved` on the product; `unsaved` ticked in the form but not saved yet; `gone` taken off the product since */
interface ColorChoice { id: string; state: 'saved' | 'unsaved' | 'gone' }

/**
 * `<app-product-media-editor>` (docs/modules/28-product-media.md section 11): the photos and the optional GLB of one product, inside the product dialog.
 * - No product id yet: files only queue; the dialog calls `flush(id)` once the product is saved, which uploads them one by one with a progress bar each.
 *   A file that fails stays in the list with «إعادة المحاولة».
 * - With an id: a picked file goes up at once. Each photo: cover star, colour (the saved colours + «كل الألوان»), alt texts, drag to reorder, delete.
 * - The model: a `.glb` picker; the dialog's live 3D view shows it (`modelPreview`, a local `blob:` URL before the upload), and its material names
 *   (read in the browser) fill the tint material select.
 * Without `catalog.edit` it is read only, with an info alert instead of the drop zone. A media change never changes the product's version.
 */
@Component({
  selector: 'app-product-media-editor',
  imports: [...MATERIAL_UI, CdkDropList, CdkDrag, CdkDragHandle, Alert, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './product-media-editor.html',
  styleUrl: './product-media-editor.scss',
})
export class ProductMediaEditor {
  /** null while the product is new: files only queue until `flush(id)` */
  readonly productId = input<string | null>(null);
  /** the product's colours as saved: the only ones a photo may take (R6) */
  readonly savedColors = input<string[]>([]);
  /** the colours ticked in the form now: one that is not saved yet is offered disabled, with «احفظ أولاً» */
  readonly colors = input<string[]>([]);
  readonly canEdit = input(false);
  /** the files not uploaded yet, after every change (the dialog knows whether a new product has files to send) */
  readonly queued = output<File[]>();

  protected readonly i18n = inject(I18n);
  private readonly api = inject(ProductMediaApi);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  protected readonly http = HTTP;
  protected readonly limit = PHOTO_LIMIT;
  protected readonly photoAccept = PHOTO_ACCEPT;
  protected readonly modelAccept = MODEL_ACCEPT;
  protected readonly formatBytes = formatBytes;

  protected readonly items = signal<MediaItem[]>([]);
  protected readonly thumbs = signal<Record<string, string>>({});
  protected readonly pending = signal<Pending[]>([]);
  protected readonly loading = signal(false);
  protected readonly loadError = signal('');
  protected readonly dragOver = signal(false);
  protected readonly reordering = signal(false);
  /** the GLB on show, and the material names read from it (null while reading) */
  protected readonly modelUrl = signal<string | null>(null);
  protected readonly materials = signal<string[] | null>(null);
  /** the GLB on show could not be read in the browser: its materials are unknown, not absent */
  protected readonly readFailed = signal(false);
  /** the tint chosen for a GLB that is not uploaded yet */
  private readonly localTint = signal<string | null>(null);
  /** the product `flush` uploaded to: from then on the editor works on it */
  private readonly flushedId = signal<string | null>(null);
  private modelSrc: ModelSource | null = null;
  private pumping: Promise<void> | null = null;
  private seq = 0;
  private loadSeq = 0;
  private readSeq = 0;

  protected readonly pid = computed(() => this.productId() ?? this.flushedId());
  protected readonly writable = computed(() => HTTP && this.canEdit());
  protected readonly photos = computed(() => this.items().filter((m) => m.kind === 'photo'));
  protected readonly model = computed(() => this.items().find((m) => m.kind === 'model') ?? null);
  protected readonly pendingModel = computed(() => this.pending().find((u) => u.kind === 'model') ?? null);
  protected readonly modelBusy = computed(() => ['preparing', 'uploading'].includes(this.pendingModel()?.phase ?? ''));
  /** a picked GLB carries its own tint until it is uploaded; after that the model's tint is saved on it */
  protected readonly tint = computed(() => (this.pendingModel() || !this.model() ? this.localTint() : this.model()!.tintMaterial));
  protected readonly tintHint = computed(() => {
    const names = this.materials();
    if (this.readFailed()) return 'catalog.media.readFailed';
    return names === null ? 'catalog.media.reading' : names.length ? 'catalog.media.tintHint' : 'catalog.media.noMaterials';
  });
  readonly modelPreview = computed<ModelPreview | null>(() => {
    const url = this.modelUrl();
    return url ? { url, tint: this.tint() } : null;
  });
  /** the saved colours, then those ticked in the form but not saved yet */
  private readonly colorChoices = computed<ColorChoice[]>(() => {
    const saved = this.savedColors();
    return [...new Set([...saved, ...this.colors()])].map((id) => ({ id, state: saved.includes(id) ? 'saved' : 'unsaved' }));
  });

  constructor() {
    registerCatalogMediaI18n();
    effect(() => {
      const id = this.pid();
      untracked(() => void this.load(id));
    });
    effect(() => {
      const m = this.model(), picked = !!this.pendingModel();
      untracked(() => this.syncModelSource(m, picked));
    });
    inject(DestroyRef).onDestroy(() => {
      for (const u of this.pending()) if (u.preview) URL.revokeObjectURL(u.preview);
      if (this.modelSrc?.own) URL.revokeObjectURL(this.modelSrc.url);
    });
  }

  /**
   * Uploads what was queued while the product was new, one file at a time with its progress. Resolves true when every file went up;
   * a failed one stays in the list with «إعادة المحاولة» (the product itself is saved already).
   */
  async flush(productId: string): Promise<boolean> {
    await this.pump(productId);
    this.flushedId.set(productId);
    return !this.pending().length;
  }

  protected choicesFor(m: MediaItem): ColorChoice[] {
    const list = this.colorChoices();
    return m.color && !list.some((c) => c.id === m.color) ? [...list, { id: m.color, state: 'gone' }] : list;
  }

  private async load(id: string | null): Promise<void> {
    const n = ++this.loadSeq;
    if (!HTTP || !id) { this.items.set([]); return; }
    this.loading.set(true);
    try {
      const list = await this.api.list(id);
      if (n !== this.loadSeq) return;
      this.items.set(list);
      this.loadError.set('');
      this.fetchThumbs(list);
    } catch (e) {
      if (n === this.loadSeq) this.loadError.set(mediaErrorText(e, this.i18n));
    } finally {
      if (n === this.loadSeq) this.loading.set(false);
    }
  }

  private fetchThumbs(list: MediaItem[]): void {
    for (const m of list) {
      if (m.kind !== 'photo' || this.thumbs()[m.id]) continue;
      this.api.objectUrl(m.productId, m.id, '480.webp').then((u) => this.thumbs.update((t) => ({ ...t, [m.id]: u })), () => undefined);
    }
  }

  // ---- adding ----
  protected pickedPhotos(e: Event): void { this.add(this.takeFiles(e)); }
  protected pickedModel(e: Event): void { const f = this.takeFiles(e)[0]; if (f) void this.addModel(f); }
  private takeFiles(e: Event): File[] {
    const el = e.target as HTMLInputElement;
    const files = Array.from(el.files ?? []);
    el.value = '';
    return files;
  }

  protected onDragOver(e: DragEvent): void {
    if (!this.writable()) return;
    e.preventDefault();
    this.dragOver.set(true);
  }

  protected onDrop(e: DragEvent): void {
    if (!this.writable()) return;
    e.preventDefault();
    this.dragOver.set(false);
    const files = Array.from(e.dataTransfer?.files ?? []);
    this.add(files.filter((f) => !isModelFile(f)));
    const glb = files.find(isModelFile);
    if (glb) void this.addModel(glb);
  }

  private add(files: File[]): void {
    let room = PHOTO_LIMIT - this.photos().length - this.pending().filter((u) => u.kind === 'photo').length;
    for (const f of files) {
      if (!isPhotoFile(f)) { this.toast.show(this.i18n.t('catalog.media.typeSkipped', { name: f.name }), 4000); continue; }
      if (room-- <= 0) { this.toast.show(this.i18n.t('media.err.limit', { n: PHOTO_LIMIT }), 4000); return; }
      this.enqueue(++this.seq, 'photo', f, URL.createObjectURL(f));
    }
  }

  /** one model per product (R4): a new GLB replaces the queued one, or (after a confirmation) the uploaded one */
  private async addModel(file: File): Promise<void> {
    if (!isModelFile(file)) { this.toast.show(this.i18n.t('catalog.media.typeSkipped', { name: file.name }), 4000); return; }
    if (this.modelBusy()) return;
    const old = this.model();
    if (old && !this.pendingModel() && !(await this.confirm.ask(this.i18n.t('catalog.media.confirmReplace', { name: old.originalName })))) return;
    const prev = this.pendingModel();
    if (prev) this.dropPending(prev.key);
    this.localTint.set(null);
    const key = ++this.seq;
    this.setModelSource({ key: 'local:' + key, url: URL.createObjectURL(file), own: true });
    this.enqueue(key, 'model', file, null);
  }

  private enqueue(key: number, kind: MediaKind, file: File, preview: string | null): void {
    this.pending.update((l) => [...l, { key, kind, file, preview, phase: 'queued', pct: 0 }]);
    this.emitQueued();
    const pid = this.pid();
    if (pid) void this.pump(pid);
  }

  private emitQueued(): void { this.queued.emit(this.pending().map((u) => u.file)); }
  private patchPending(key: number, p: Partial<Pending>): void { this.pending.update((l) => l.map((u) => (u.key === key ? { ...u, ...p } : u))); }
  private dropPending(key: number): void {
    const u = this.pending().find((x) => x.key === key);
    if (u?.preview) URL.revokeObjectURL(u.preview);
    this.pending.update((l) => l.filter((x) => x.key !== key));
  }

  /** sends the queued files one at a time, in the order they were added (a second call while sending shares the run) */
  private pump(pid: string): Promise<void> {
    this.pumping ??= this.drain(pid).finally(() => {
      this.pumping = null;
      if (this.next()) void this.pump(pid);
    });
    return this.pumping;
  }
  private async drain(pid: string): Promise<void> {
    for (let u = this.next(); u; u = this.next()) await this.send(u, pid);
  }
  private next(): Pending | undefined { return this.pending().find((u) => u.phase === 'queued'); }

  private async send(u: Pending, pid: string): Promise<void> {
    this.patchPending(u.key, { phase: 'preparing', pct: 0, error: undefined });
    try {
      const prepared = u.kind === 'photo' ? await shrinkImage(u.file) : { blob: u.file as Blob, name: u.file.name };
      if (prepared.blob.size > MAX_BYTES[u.kind]) throw new Error(this.i18n.t('media.err.tooLarge', { mb: MAX_BYTES[u.kind] / MB }));
      this.patchPending(u.key, { phase: 'uploading' });
      const tint = u.kind === 'model' ? this.localTint() : null;
      const saved = await this.api.upload(pid, prepared.blob, prepared.name, { kind: u.kind, tintMaterial: tint }, (pct) => this.patchPending(u.key, { pct }));
      if (u.kind === 'model') {
        // the picked file stays on show as the uploaded model (no second download of the same bytes)
        if (this.modelSrc?.key === 'local:' + u.key) this.modelSrc = { ...this.modelSrc, key: saved.id };
        this.localTint.set(null);
      }
      this.dropPending(u.key);
      this.items.update((l) => (u.kind === 'model'
        ? [...l.filter((m) => m.kind !== 'model'), saved]
        : [...l.filter((m) => m.kind === 'photo'), saved, ...l.filter((m) => m.kind === 'model')]));
      this.fetchThumbs([saved]);
      this.emitQueued();
    } catch (e) {
      this.patchPending(u.key, { phase: 'failed', error: e instanceof Error && !(e instanceof ApiError) ? e.message : mediaErrorText(e, this.i18n) });
    }
  }

  protected retry(u: Pending): void {
    const pid = this.pid();
    if (!pid) return;
    this.patchPending(u.key, { phase: 'queued', error: undefined, pct: 0 });
    void this.pump(pid);
  }

  protected unqueue(u: Pending): void {
    this.dropPending(u.key);
    if (u.kind === 'model') {
      this.localTint.set(null);
      if (this.modelSrc?.key === 'local:' + u.key) this.setModelSource(null);
    }
    this.emitQueued();
  }

  // ---- editing (with If-Match: each answer replaces the item and its version) ----
  protected async setCover(m: MediaItem): Promise<void> {
    if (m.isCover || !this.writable()) return;
    // the old cover lost its star and the list puts the new one first (R7)
    if (await this.save(m, { isCover: true })) await this.load(m.productId);
  }
  protected setColor(m: MediaItem, color: string): void { void this.save(m, { color: color || null }); }
  protected setAlt(m: MediaItem, field: 'altAr' | 'altEn', value: string): void {
    const v = value.trim() || null;
    if (v !== (this.current(m)[field] ?? null)) void this.save(m, { [field]: v });
  }
  protected setTint(name: string): void {
    const m = this.model();
    if (this.pendingModel() || !m) this.localTint.set(name || null);
    else void this.save(m, { tintMaterial: name || null });
  }

  private current(m: MediaItem): MediaItem { return this.items().find((x) => x.id === m.id) ?? m; }

  private async save(m: MediaItem, changes: MediaChanges): Promise<boolean> {
    try {
      const next = await this.api.patch(this.current(m), changes);
      this.items.update((l) => l.map((x) => (x.id === next.id ? next : x)));
      return true;
    } catch (e) {
      this.toast.show(mediaErrorText(e, this.i18n), 5000);
      void this.load(m.productId);
      return false;
    }
  }

  protected async remove(m: MediaItem): Promise<void> {
    if (!(await this.confirm.ask(this.i18n.t('catalog.media.confirmDelete', { name: m.originalName })))) return;
    try {
      await this.api.remove(this.current(m));
      this.toast.show(this.i18n.t('catalog.media.deleted'));
    } catch (e) {
      this.toast.show(mediaErrorText(e, this.i18n), 5000);
    }
    // deleting the cover makes the first photo in the order the cover (R7)
    void this.load(m.productId);
  }

  /** R8: the new order of every live id (the model last); the answer is the list in the server's order */
  protected async drop(e: CdkDragDrop<MediaItem[]>): Promise<void> {
    if (e.previousIndex === e.currentIndex) return;
    const photos = [...this.photos()];
    moveItemInArray(photos, e.previousIndex, e.currentIndex);
    const model = this.model();
    const list = model ? [...photos, model] : photos;
    const productId = list[0].productId;
    this.items.set(list);
    this.reordering.set(true);
    try {
      this.items.set(await this.api.reorder(productId, list.map((m) => m.id)));
    } catch (err) {
      this.toast.show(mediaErrorText(err, this.i18n), 5000);
      void this.load(productId);
    } finally {
      this.reordering.set(false);
    }
  }

  // ---- the model preview ----
  /** a picked GLB stays on show until it is uploaded or taken out of the list; otherwise the uploaded model, if any */
  private syncModelSource(m: MediaItem | null, picked: boolean): void {
    if (picked) return;
    if (!m) { if (this.modelSrc) this.setModelSource(null); return; }
    if (this.modelSrc?.key === m.id) return;
    this.api.objectUrl(m.productId, m.id, 'model.glb').then((url) => {
      if (this.model()?.id === m.id && !this.pendingModel()) this.setModelSource({ key: m.id, url, own: false });
    }, () => undefined);
  }

  private setModelSource(src: ModelSource | null): void {
    const old = this.modelSrc;
    if (old?.own && old.url !== src?.url) URL.revokeObjectURL(old.url);
    this.modelSrc = src;
    this.modelUrl.set(src?.url ?? null);
    this.materials.set(null);
    this.readFailed.set(false);
    const n = ++this.readSeq;
    if (!src) return;
    this.readNames(src.url).then(
      (names) => { if (n === this.readSeq) this.materials.set(names); },
      () => {
        if (n !== this.readSeq) return;
        this.materials.set([]);
        this.readFailed.set(true);
      },
    );
  }

  /** the named materials of a GLB, read in the browser (three is loaded lazily); rejects when the file cannot be loaded or parsed */
  protected async readNames(url: string): Promise<string[]> {
    const { loadGlb, materialNames, disposeModel } = await import('../../../shared/three/glb-model');
    const root = await loadGlb(url);
    try { return materialNames(root); } finally { disposeModel(root); }
  }
}
