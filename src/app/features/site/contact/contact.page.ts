import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Seo } from '../../../core/seo/seo.service';
import { SITE_URL } from '../../../core/seo/site-url';
import { breadcrumbs } from '../seo/site-schema';
import { Reveal, RevealGroup } from '../../../shared/motion';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { contactInfo } from '../site.data';
import { ApiError } from '../../../data/http/api-client';
import { crmErrorText } from '../../../data/http/crm.errors';
import { QuotesFacade } from '../quotes.facade';
import { SiteIcon } from '../ui/site-icon';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** the API's limit on a quote request's notes (the message is sent as `notes`) */
const MAX_MESSAGE = 2000;

@Component({
  selector: 'app-contact-page',
  imports: [TPipe, SiteIcon, Reveal, RevealGroup],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './contact.page.html',
  styleUrl: './contact.page.scss',
})
export default class ContactPage {
  protected readonly i18n = inject(I18n);
  private readonly seo = inject(Seo);
  private readonly site = inject(SITE_URL);
  private readonly quotes = inject(QuotesFacade);
  protected readonly info = computed(contactInfo);
  protected readonly tel = computed(() => 'tel:' + this.info().phone.replaceAll(' ', ''));
  protected readonly wa = computed(() => 'https://wa.me/' + this.info().whatsapp);

  protected readonly name = signal('');
  protected readonly phone = signal('');
  protected readonly email = signal('');
  protected readonly city = signal('');
  protected readonly message = signal('');
  protected readonly submitted = signal(false);
  protected readonly sending = signal(false);
  /** a message is a question, not an order: no number and no tracking link after it is sent */
  protected readonly done = signal(false);
  protected readonly failMsg = signal('');
  protected readonly maxMessage = MAX_MESSAGE;
  /** a 400 from the API about `notes` is shown under the message field, in our words (the API names the field "notes") */
  protected readonly msgServerErr = signal('');

  constructor() {
    effect(() => {
      const t = (k: string) => this.i18n.t(k);
      this.seo.set({
        title: t('seo.contact.title'), description: t('seo.contact.desc'), path: '/contact',
        jsonLd: [breadcrumbs(this.site, [{ name: t('site.nav.home'), path: '' }, { name: t('site.nav.contact'), path: 'contact' }])],
      });
    });
  }

  protected readonly errors = computed(() => ({
    name: this.name().trim() ? '' : 'site.cfg.err.name',
    phone: this.phone().replace(/\D/g, '').length >= 8 ? '' : 'site.cfg.err.phone',
    email: EMAIL_RE.test(this.email().trim()) ? '' : 'site.cfg.err.email',
    message: !this.message().trim() ? 'site.contact.err.message' : this.message().trim().length > MAX_MESSAGE ? 'site.contact.err.long' : '',
  }));
  protected readonly msgErr = computed(() => (this.submitted() && this.errors().message) || this.msgServerErr());
  protected readonly valid = computed(() => Object.values(this.errors()).every((e) => !e));

  protected on(sig: { set(v: string): void }, ev: Event): void {
    sig.set((ev.target as HTMLInputElement).value);
    if (sig === this.message) this.msgServerErr.set('');
  }

  protected async send(ev: Event): Promise<void> {
    ev.preventDefault();
    this.submitted.set(true);
    if (!this.valid() || this.sending()) return;
    this.sending.set(true); this.done.set(false); this.failMsg.set(''); this.msgServerErr.set('');
    try {
      await this.quotes.create({
        customerName: this.name().trim(), phone: this.phone().trim(), email: this.email().trim() || undefined,
        city: this.city().trim() || undefined, notes: this.message().trim(), lines: [], total: 0, source: 'contact',
      });
      this.done.set(true);
      this.name.set(''); this.phone.set(''); this.email.set(''); this.city.set(''); this.message.set('');
      this.submitted.set(false);
    } catch (e) {
      const a = ApiError.from(e);
      const fields = a.status === 400 ? Object.keys((a.body as { errors?: Record<string, unknown> } | undefined)?.errors ?? {}) : [];
      if (fields.length && fields.every((f) => /^notes$/i.test(f))) { this.msgServerErr.set('site.contact.err.long'); return; }
      this.failMsg.set(a.status >= 400 && a.status < 500 ? crmErrorText(e, this.i18n) : this.i18n.t('site.cfg.fail'));
    } finally { this.sending.set(false); }
  }
}
