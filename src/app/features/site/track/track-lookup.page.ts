import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { Seo } from '../../../core/seo/seo.service';
import { DATA_MODE } from '../../../data/data.config';
import { ApiError } from '../../../data/http/api-client';
import { PublicTrackingApi } from '../../../data/http/tracking.api';
import { LookupProblem, lookupProblems } from '../../../domain/tracking/tracking';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { TRACK_PAGE_MESSAGES } from './track.i18n';

/**
 * `/track` (spec 27 section 6.4): a customer without the link finds the order by its number and the phone we have. One answer for every miss (the API also answers misses as slowly as hits), a hidden bot trap,
 * and "try again in a minute" on the rate limit. A match goes to `/track/:token`.
 */
@Component({
  selector: 'app-track-lookup-page',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: block; }
    .container.narrow { max-inline-size: 32rem; }
    .form { padding: 1.4rem 1.2rem; display: grid; gap: 1rem; }
    .form p { margin: 0; }
    /* the same boxed field as the configurator (styles/_base.scss), a touch larger for the phone */
    input:not(.hp) { font-size: 1.05rem; min-block-size: 48px; color: var(--ink); }
    input::placeholder { color: var(--mut); opacity: 1; }
    .req { color: var(--bad); margin-inline-start: .15rem; }
    .err { color: var(--bad); font-weight: 500; }
    /* a utility page: a short head so the form starts above the fold */
    .page-head.compact { padding-block: calc(var(--head-h) + clamp(1.2rem, 3vw, 2.4rem)) clamp(1.4rem, 3vw, 2.4rem); }
    .page-head.compact h1 { font-size: clamp(2rem, 1.3rem + 2.2vw, 3.2rem); }
    [aria-invalid='true'] { border-color: var(--bad); }
    .hp { position: absolute; inset-inline-start: -9999px; inline-size: 1px; block-size: 1px; opacity: 0; pointer-events: none; }
    .btn[type='submit'] { justify-self: stretch; justify-content: center; min-block-size: 52px; }
  `,
  template: `
    <section class="page-head compact night glow">
      <div class="container">
        <h1>{{ 'tl.title' | t }}</h1>
      </div>
    </section>
    <section class="sec linen">
      <div class="container narrow">
        <form class="card-s form" (submit)="find($event)" novalidate>
          <p class="muted">{{ 'tl.sub' | t }}</p>
          <label class="field"><span>{{ 'tl.orderNo' | t }}<span class="req" aria-hidden="true">*</span></span>
            <input type="text" required dir="ltr" autocomplete="off" autocapitalize="characters" spellcheck="false" [attr.placeholder]="'tl.orderHint' | t" [value]="orderNo()" (input)="orderNo.set(val($event))" [attr.aria-invalid]="err('orderNo') ? 'true' : null" />
            @if (err('orderNo')) { <small class="err">{{ 'tl.errOrder' | t }}</small> }
          </label>
          <label class="field"><span>{{ 'tl.phone' | t }}<span class="req" aria-hidden="true">*</span></span>
            <input type="tel" required dir="ltr" inputmode="tel" autocomplete="tel" [value]="phone()" (input)="phone.set(val($event))" [attr.aria-invalid]="err('phone') ? 'true' : null" />
            @if (err('phone')) { <small class="err">{{ 'tl.errPhone' | t }}</small> }
          </label>
          <label class="field"><span>{{ 'tl.email' | t }}<span class="req" aria-hidden="true">*</span></span>
            <input type="email" required dir="ltr" inputmode="email" autocomplete="email" [value]="email()" (input)="email.set(val($event))" [attr.aria-invalid]="err('email') ? 'true' : null" />
            @if (err('email')) { <small class="err">{{ 'tl.errEmail' | t }}</small> } @else { <small class="muted">{{ 'tl.emailHint' | t }}</small> }
          </label>
          @if (failMsg()) { <p class="alert bad" role="alert">{{ failMsg() }}</p> }
          <!-- the bot trap: a human never sees it, the API drops a lookup that fills it -->
          <input class="hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" />
          <button class="btn brass lg" type="submit" [disabled]="busy()">{{ (busy() ? 'tl.searching' : 'tl.go') | t }}</button>
        </form>
      </div>
    </section>`,
})
export default class TrackLookupPage {
  private readonly i18n = inject(I18n);
  private readonly api = DATA_MODE === 'http' ? inject(PublicTrackingApi) : null;
  private readonly router = inject(Router);
  private readonly seo = inject(Seo);
  protected readonly orderNo = signal('');
  protected readonly phone = signal('');
  protected readonly email = signal('');
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  protected readonly failMsg = signal('');
  protected readonly problems = computed(() => lookupProblems(this.orderNo(), this.phone(), this.email()));

  constructor() {
    this.i18n.add(TRACK_PAGE_MESSAGES);
    effect(() => { this.seo.noindex(this.i18n.t('tl.title')); });
  }

  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected err(rule: LookupProblem): boolean { return this.submitted() && this.problems().includes(rule); }

  protected async find(ev: Event): Promise<void> {
    ev.preventDefault();
    this.submitted.set(true);
    if (this.problems().length || this.busy()) return;
    if (!this.api) { this.failMsg.set(this.i18n.t('tp.unavailable')); return; }
    this.busy.set(true);
    this.failMsg.set('');
    try {
      const token = await this.api.lookup(this.orderNo(), this.phone(), this.email());
      await this.router.navigate(['/track', token]);
    } catch (e) {
      const a = ApiError.from(e);
      this.failMsg.set(this.i18n.t(a.status === 404 || a.status === 400 ? 'tl.miss' : a.status === 429 ? 'tl.rate' : 'tl.fail'));
    } finally { this.busy.set(false); }
  }
}
