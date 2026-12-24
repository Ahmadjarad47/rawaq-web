import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Seo } from '../../../core/seo/seo.service';
import { ApiError } from '../../../data/http/api-client';
import { PublicReviewApi } from '../../../data/http/reviews.api';
import { PublicFilesApi } from '../../../data/http/files.api';
import { COMMENT_MAX, DISPLAY_NAME_MAX, PublicReview, RATING_VALUES, isLowRating, reviewProblems } from '../../../domain/reviews/reviews';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { contactInfo } from '../site.data';
import { SiteIcon } from '../ui/site-icon';
import { PhotoPicker } from '../ui/photo-picker';
import { REVIEW_PAGE_MESSAGES } from './review.i18n';

type Load = 'loading' | 'ok' | 'notfound' | 'error';
const ERR_KEY = { rating: 'rvp.errRating', comment: 'rvp.errComment', displayName: 'rvp.errName' } as const;

/**
 * `/review/:token` (spec 25): the page a customer reaches from the message after the installation, with no sign-in. One big question, five large stars; once a star is chosen the comment, the short name to show and the
 * consent to publish (never ticked for them) appear, and one button sends it. The thank-you page shows the Google review button to EVERY customer whatever their stars (Google forbids picking who is asked); a low
 * rating also says the team will get in touch. For the phone first, never indexed and never cached. Nothing private is shown: no customer, no phone, no price, no order number.
 */
@Component({
  selector: 'app-review-page',
  imports: [TPipe, PhotoPicker, SiteIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './review.page.html',
  styleUrl: './review.page.scss',
})
export default class ReviewPage {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(PublicReviewApi);
  private readonly seo = inject(Seo);
  private readonly files = inject(PublicFilesApi);
  private readonly picker = viewChild(PhotoPicker);
  /** part 15: how many photos the customer may add with the review (0 hides the picker) */
  protected readonly photoLimit = signal(0);
  protected readonly photoMax = signal(10 * 1024 * 1024);
  /** the photos that went up with the review (shown on the thank-you page) */
  protected readonly photosSent = signal(0);
  /** route param :token */
  readonly token = input<string>();

  protected readonly state = signal<Load>('loading');
  protected readonly page = signal<PublicReview | null>(null);
  protected readonly rating = signal(0);
  protected readonly comment = signal('');
  protected readonly name = signal('');
  protected readonly consent = signal(false);
  protected readonly submitted = signal(false);
  protected readonly sending = signal(false);
  protected readonly failMsg = signal('');
  /** after a successful submit in this visit: the Google link of the settings (or null) */
  protected readonly done = signal<{ google: string | null; rating: number } | null>(null);
  protected readonly stars = RATING_VALUES;
  protected readonly commentMax = COMMENT_MAX;
  protected readonly nameMax = DISPLAY_NAME_MAX;
  protected readonly company = computed(() => { const p = this.page(); return p ? this.i18n.pick(p.companyName, p.companyNameEn) : ''; });
  protected readonly problems = computed(() => reviewProblems(this.rating(), this.comment(), this.name()));
  protected readonly phone = computed(() => contactInfo().phone);
  protected readonly tel = computed(() => 'tel:' + this.phone().replaceAll(' ', ''));
  /** the thank-you page: right after the submit, or when the link was already used (the API says `submitted`) */
  protected readonly thanks = computed(() => this.done() ?? (this.page()?.state === 'submitted' ? { google: this.page()!.googleReviewUrl, rating: this.page()!.rating ?? 0 } : null));
  protected readonly low = computed(() => isLowRating(this.thanks()?.rating));

  constructor() {
    inject(I18n).add(REVIEW_PAGE_MESSAGES);
    effect(() => { this.seo.noindex(this.i18n.t('rvp.title')); });
    effect(() => { const t = this.token(); if (t) void this.load(t); });
    this.files.limits().then((l) => { this.photoLimit.set(l.photoLimit); this.photoMax.set(l.maxPhotoBytes); }, () => undefined);
  }

  protected async load(token = this.token() ?? ''): Promise<void> {
    this.state.set('loading');
    try { this.page.set(await this.api.review(token)); this.state.set('ok'); } catch (e) {
      this.state.set(ApiError.from(e).status === 404 ? 'notfound' : 'error');
    }
  }

  protected pick(n: number): void { this.rating.set(n); }
  protected on(sig: { set(v: string): void }, ev: Event): void { sig.set((ev.target as HTMLInputElement).value); }
  protected err(rule: 'rating' | 'comment' | 'displayName'): string { return this.submitted() && this.problems().includes(rule) ? ERR_KEY[rule] : ''; }

  protected async send(ev: Event): Promise<void> {
    ev.preventDefault();
    this.submitted.set(true);
    const token = this.token();
    if (!token || this.problems().length || this.sending()) return;
    this.sending.set(true); this.failMsg.set('');
    try {
      const r = await this.api.submit(token, { rating: this.rating(), comment: this.comment(), displayName: this.name(), consentPublish: this.consent() });
      // part 15 R16: the photos go on the review that was just submitted
      const picker = this.picker();
      if (picker?.hasPhotos()) this.photosSent.set((await picker.uploadAll((blob, name, progress) => this.files.reviewPhoto(token, blob, name, progress))).sent);
      this.done.set({ google: r.googleReviewUrl, rating: this.rating() });
    } catch (e) {
      const a = ApiError.from(e);
      if (a.code === 'Review.Expired') { void this.load(token); return; }
      if (a.code === 'Review.AlreadySubmitted') { void this.load(token); return; }
      this.failMsg.set(a.status === 429 ? this.i18n.t('rvp.rateLimit') : this.i18n.t('rvp.fail'));
    } finally { this.sending.set(false); }
  }
}
