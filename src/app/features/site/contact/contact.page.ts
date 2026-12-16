import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { Seo } from '../../../core/seo/seo.service';
import { SITE_URL } from '../../../core/seo/site-url';
import { breadcrumbs } from '../seo/site-schema';
import { Reveal, RevealGroup } from '../../../shared/motion';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { CONTACT } from '../site.data';
import { ApiError } from '../../../data/http/api-client';
import { crmErrorText } from '../../../data/http/crm.errors';
import { QuotesFacade } from '../quotes.facade';
import { SiteIcon } from '../ui/site-icon';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Component({
  selector: 'app-contact-page',
  imports: [TPipe, SiteIcon, Reveal, RevealGroup, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './contact.page.html',
  styleUrl: './contact.page.scss',
})
export default class ContactPage {
  protected readonly i18n = inject(I18n);
  private readonly seo = inject(Seo);
  private readonly site = inject(SITE_URL);
  private readonly quotes = inject(QuotesFacade);
  protected readonly info = CONTACT;
  protected readonly tel = 'tel:' + CONTACT.phone.replaceAll(' ', '');
  protected readonly wa = 'https://wa.me/' + CONTACT.whatsapp;

  protected readonly name = signal('');
  protected readonly phone = signal('');
  protected readonly email = signal('');
  protected readonly city = signal('');
  protected readonly message = signal('');
  protected readonly submitted = signal(false);
  protected readonly sending = signal(false);
  protected readonly doneId = signal('');
  /** spec 27 addendum: the tracking page key of the request just sent */
  protected readonly doneToken = signal('');
  protected readonly failMsg = signal('');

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
    email: !this.email().trim() || EMAIL_RE.test(this.email().trim()) ? '' : 'site.cfg.err.email',
    message: this.message().trim() ? '' : 'site.contact.err.message',
  }));
  protected readonly valid = computed(() => Object.values(this.errors()).every((e) => !e));

  protected on(sig: { set(v: string): void }, ev: Event): void { sig.set((ev.target as HTMLInputElement).value); }

  protected async send(ev: Event): Promise<void> {
    ev.preventDefault();
    this.submitted.set(true);
    if (!this.valid() || this.sending()) return;
    this.sending.set(true); this.failMsg.set('');
    try {
      const q = await this.quotes.create({
        customerName: this.name().trim(), phone: this.phone().trim(), email: this.email().trim() || undefined,
        city: this.city().trim() || undefined, notes: this.message().trim(), lines: [], total: 0, source: 'contact',
      });
      this.doneId.set(q.no);
      this.doneToken.set(q.trackingToken ?? '');
      this.name.set(''); this.phone.set(''); this.email.set(''); this.city.set(''); this.message.set('');
      this.submitted.set(false);
    } catch (e) {
      const a = ApiError.from(e);
      this.failMsg.set(a.status >= 400 && a.status < 500 ? crmErrorText(e, this.i18n) : this.i18n.t('site.cfg.fail'));
    } finally { this.sending.set(false); }
  }
}
