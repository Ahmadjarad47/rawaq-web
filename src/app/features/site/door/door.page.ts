import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Seo } from '../../../core/seo/seo.service';
import { ApiError } from '../../../data/http/api-client';
import { PublicDoorApi } from '../../../data/http/aftersales.api';
import { PublicFilesApi } from '../../../data/http/files.api';
import { DOOR_COLORS } from '../../../domain/catalog/product';
import { PublicDoor, ticketProblems } from '../../../domain/aftersales/aftersales';
import { FDatePipe } from '../../../shared/pipes/kwd.pipe';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { DoorArt } from '../ui/door-art';
import { SiteIcon } from '../ui/site-icon';
import { PhotoPicker } from '../ui/photo-picker';
import { DOOR_MESSAGES } from './door.i18n';

type Load = 'loading' | 'ok' | 'notfound' | 'error';
const ERR_KEY = { name: 'door.errName', phone: 'door.errPhone', description: 'door.errDesc' } as const;

/**
 * `/d/:token` (spec 19): the page a customer reaches by scanning the QR sticker on the door frame, with no sign-in. It shows the door (product, colour, size, install day), the warranty (green and the days left,
 * or grey when it ended), the next maintenance day, the live service request if there is one, a short request form and the company phone and WhatsApp. It is for the phone first, never indexed and never cached
 * (the API answers `no-store`). Nothing private is shown: no price, no customer, no order number.
 */
@Component({
  selector: 'app-door-page',
  imports: [TPipe, FDatePipe, DoorArt, PhotoPicker, SiteIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './door.page.html',
  styleUrl: './door.page.scss',
})
export default class DoorPage {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(PublicDoorApi);
  private readonly seo = inject(Seo);
  private readonly files = inject(PublicFilesApi);
  private readonly picker = viewChild(PhotoPicker);
  /** part 15: how many photos a customer may add (0 hides the picker; unknown until the limits answer) */
  protected readonly photoLimit = signal(0);
  protected readonly photoMax = signal(10 * 1024 * 1024);
  /** route param :token */
  readonly token = input<string>();

  protected readonly state = signal<Load>('loading');
  protected readonly door = signal<PublicDoor | null>(null);
  protected readonly name = signal('');
  protected readonly phone = signal('');
  protected readonly desc = signal('');
  protected readonly submitted = signal(false);
  protected readonly sending = signal(false);
  protected readonly sent = signal<{ no: string; existing: boolean } | null>(null);
  protected readonly failMsg = signal('');
  protected readonly colorName = computed(() => { const c = this.door()?.color; const k = DOOR_COLORS.find((x) => x.id === c); return k ? this.i18n.pick(k.ar, k.en) : c ?? ''; });
  protected readonly productName = computed(() => { const p = this.door()?.product; return p ? this.i18n.pick(p.nameAr, p.nameEn) : ''; });
  protected readonly tel = computed(() => 'tel:' + (this.door()?.contact.phone ?? '').replaceAll(' ', ''));
  protected readonly wa = computed(() => 'https://wa.me/' + (this.door()?.contact.whatsapp ?? ''));
  protected readonly problems = computed(() => ticketProblems(this.name(), this.phone(), this.desc()));

  constructor() {
    inject(I18n).add(DOOR_MESSAGES);
    effect(() => { this.seo.noindex(this.i18n.t('door.title')); });
    effect(() => { const t = this.token(); if (t) void this.load(t); });
    this.files.limits().then((l) => { this.photoLimit.set(l.photoLimit); this.photoMax.set(l.maxPhotoBytes); }, () => undefined);
  }

  protected async load(token = this.token() ?? ''): Promise<void> {
    this.state.set('loading');
    try { this.door.set(await this.api.door(token)); this.state.set('ok'); } catch (e) {
      this.state.set(ApiError.from(e).status === 404 ? 'notfound' : 'error');
    }
  }

  protected on(sig: { set(v: string): void }, ev: Event): void { sig.set((ev.target as HTMLInputElement).value); }
  protected err(rule: 'name' | 'phone' | 'description'): string { return this.submitted() && this.problems().includes(rule) ? ERR_KEY[rule] : ''; }

  protected async send(ev: Event): Promise<void> {
    ev.preventDefault();
    this.submitted.set(true);
    const token = this.token();
    if (!token || this.problems().length || this.sending()) return;
    this.sending.set(true); this.failMsg.set('');
    try {
      const r = await this.api.request(token, { name: this.name().trim(), phone: this.phone().trim(), description: this.desc().trim() });
      this.sent.set({ no: r.ticketNo, existing: r.existing });
      // part 15 R15: the photos go on the request that now exists (a new one or the live one it was added to)
      const picker = this.picker();
      if (picker?.hasPhotos()) await picker.uploadAll((blob, name, progress) => this.files.doorPhoto(token, blob, name, progress));
      this.desc.set(''); this.submitted.set(false);
      void this.load(token); // the page now shows the live ticket
    } catch (e) {
      const a = ApiError.from(e);
      this.failMsg.set(a.code === 'DoorUnit.OrderCancelled' ? this.i18n.t('door.cancelled') : a.code === 'DoorUnit.Inactive' ? this.i18n.t('door.inactiveText') : a.status === 429 ? this.i18n.t('door.rate') : this.i18n.t('door.fail'));
    } finally { this.sending.set(false); }
  }
}
