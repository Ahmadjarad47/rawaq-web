import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, signal } from '@angular/core';
import { I18n, Messages } from '../../../core/i18n/i18n.service';
import { ApiError } from '../../../data/http/api-client';
import { ProgressFn } from '../../../data/http/files.api';
import { PHOTO_ACCEPT, fileType, formatBytes } from '../../../domain/files/files';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { shrinkImage } from '../../../shared/util/image-shrink';
import { SiteIcon } from './site-icon';

const MESSAGES: Messages = {
  ar: {
    'pp.title': 'صور (اختياري)', 'pp.hint': 'حتى {n} صور، كل صورة حتى {max}.', 'pp.add': 'إضافة صورة', 'pp.camera': 'تصوير', 'pp.remove': 'إزالة الصورة',
    'pp.type': 'هذا الملف ليس صورة (JPEG أو PNG أو WebP).', 'pp.size': 'الصورة أكبر من {max}.', 'pp.sending': 'جارٍ رفع الصور… {i} من {n}',
    'pp.sent': 'تم إرفاق {n} صورة.', 'pp.someFailed': 'تعذّر رفع {n} صورة. يمكنك إرسالها عبر واتساب.', 'pp.limit': 'وصلت الصور إلى الحد المسموح.',
  },
  en: {
    'pp.title': 'Photos (optional)', 'pp.hint': 'Up to {n} photos, each up to {max}.', 'pp.add': 'Add a photo', 'pp.camera': 'Take a photo', 'pp.remove': 'Remove the photo',
    'pp.type': 'This file is not a photo (JPEG, PNG or WebP).', 'pp.size': 'The photo is larger than {max}.', 'pp.sending': 'Uploading the photos… {i} of {n}',
    'pp.sent': '{n} photo(s) attached.', 'pp.someFailed': '{n} photo(s) could not be uploaded. You can send them on WhatsApp.', 'pp.limit': 'The photo limit was reached.',
  },
};

interface Picked { key: number; file: File; preview: string }

/** what `uploadAll` sends one photo with (the door or the review endpoint) */
export type SendPhoto = (blob: Blob, name: string, onProgress: ProgressFn) => Promise<unknown>;

/**
 * A light photo picker for the public pages (spec 15 R15, R16; no Material): up to `limit` photos chosen from the gallery or the camera, with previews to remove. The page sends its form first
 * and then calls `uploadAll` (the photos go on the request or the review that now exists); each photo is made smaller on the phone first (and HEIC becomes JPEG where the browser can).
 */
@Component({
  selector: 'app-photo-picker',
  imports: [TPipe, SiteIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pp">
      <span class="lbl">{{ 'pp.title' | t }}</span>
      <small class="muted">{{ 'pp.hint' | t: { n: limit(), max: maxText() } }}</small>
      @if (picked().length) {
        <ul class="thumbs">
          @for (p of picked(); track p.key) {
            <li><img [src]="p.preview" alt="" /><button type="button" class="x" (click)="remove(p)" [attr.aria-label]="'pp.remove' | t" [disabled]="busy()">×</button></li>
          }
        </ul>
      }
      @if (picked().length < limit() && !busy()) {
        <div class="btns">
          <label class="btn sm"><app-sicon name="plus" /> {{ 'pp.add' | t }}<input type="file" [accept]="accept" multiple (change)="add($event)" /></label>
          <label class="btn sm"><app-sicon name="camera" /> {{ 'pp.camera' | t }}<input type="file" accept="image/*" capture="environment" (change)="add($event)" /></label>
        </div>
      }
      @if (busy()) { <progress [value]="progress()" max="100"></progress><small class="muted">{{ 'pp.sending' | t: { i: current(), n: picked().length } }}</small> }
      @if (note()) { <small class="note" role="status">{{ note() }}</small> }
    </div>`,
  styles: [`
    .pp { display: grid; gap: .45rem; }
    .lbl { font-size: .85rem; color: var(--mut); }
    .muted { color: var(--mut); }
    .thumbs { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: .5rem; }
    .thumbs li { position: relative; inline-size: 72px; block-size: 72px; border-radius: 10px; overflow: hidden; border: 1px solid var(--line); }
    .thumbs img { inline-size: 100%; block-size: 100%; object-fit: cover; display: block; }
    .x { position: absolute; inset-block-start: 2px; inset-inline-end: 2px; inline-size: 24px; block-size: 24px; border-radius: 50%; border: 0; background: var(--overlay); color: var(--on-dark); cursor: pointer; line-height: 1; }
    .btns { display: flex; flex-wrap: wrap; gap: .5rem; }
    .btns label { position: relative; display: inline-flex; gap: .4rem; align-items: center; cursor: pointer; }
    .btns input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
    progress { inline-size: 100%; accent-color: var(--brass); }
    .note { color: var(--ink2); }
  `],
})
export class PhotoPicker {
  readonly limit = input(5);
  readonly maxBytes = input(10 * 1024 * 1024);
  private readonly i18n = inject(I18n);
  protected readonly accept = PHOTO_ACCEPT + ',image/heic,image/heif';
  protected readonly picked = signal<Picked[]>([]);
  protected readonly busy = signal(false);
  protected readonly progress = signal(0);
  protected readonly current = signal(0);
  protected readonly note = signal('');
  private seq = 0;

  constructor() {
    this.i18n.add(MESSAGES);
    inject(DestroyRef).onDestroy(() => this.picked().forEach((p) => URL.revokeObjectURL(p.preview)));
  }

  protected maxText(): string { return formatBytes(this.maxBytes()); }

  protected add(e: Event): void {
    const el = e.target as HTMLInputElement;
    const files = Array.from(el.files ?? []);
    el.value = '';
    this.note.set('');
    for (const file of files) {
      if (this.picked().length >= this.limit()) { this.note.set(this.i18n.t('pp.limit')); break; }
      const type = fileType(file);
      if (!type.startsWith('image/')) { this.note.set(this.i18n.t('pp.type')); continue; }
      this.picked.update((l) => [...l, { key: ++this.seq, file, preview: URL.createObjectURL(file) }]);
    }
  }

  protected remove(p: Picked): void {
    URL.revokeObjectURL(p.preview);
    this.picked.update((l) => l.filter((x) => x.key !== p.key));
  }

  /** whether there is anything to send */
  hasPhotos(): boolean { return this.picked().length > 0; }

  /** sends the picked photos one after the other; returns how many went and how many failed (the picker empties itself) */
  async uploadAll(send: SendPhoto): Promise<{ sent: number; failed: number }> {
    const list = this.picked();
    let sent = 0, failed = 0;
    this.busy.set(true);
    for (let i = 0; i < list.length; i++) {
      this.current.set(i + 1);
      this.progress.set(0);
      try {
        const prepared = await shrinkImage(list[i].file);
        if (prepared.blob.size > this.maxBytes()) { failed++; continue; }
        await send(prepared.blob, prepared.name, (pct) => this.progress.set(pct));
        sent++;
      } catch (e) {
        failed++;
        if (ApiError.from(e).code === 'Attachment.LimitReached') { failed += list.length - i - 1; break; }
      }
    }
    list.forEach((p) => URL.revokeObjectURL(p.preview));
    this.picked.set([]);
    this.busy.set(false);
    this.note.set(failed ? this.i18n.t('pp.someFailed', { n: failed }) : sent ? this.i18n.t('pp.sent', { n: sent }) : '');
    return { sent, failed };
  }
}
