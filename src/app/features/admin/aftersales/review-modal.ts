import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { TextFieldModule } from '@angular/cdk/text-field';
import { I18n } from '../../../core/i18n/i18n.service';
import { permChecker } from '../../../core/auth/can';
import { Toast } from '../../../core/toast.service';
import { NOTE_MAX, Review, ReviewAction, canModerate, canRequestAgain, isLowRating } from '../../../domain/reviews/reviews';
import { Alert, Confirm, FDatePipe, MATERIAL_UI, Modal, Pill, TPipe } from '../../../shared/ui';
import { REVIEW_KIND } from './review-kind';
import { ReviewsFacade } from './reviews.facade';

/**
 * One review. It shows what the customer wrote (the stars and the words are never edited), whether they agreed to publish, and the private link. The office publishes a submitted or hidden review (only with the
 * customer's consent) or hides a submitted or published one, with an internal note; a review whose link was not answered yet can have its request sent again (up to three messages). Every moderation carries the ETag.
 */
import { Attachments } from '../shared/attachments/attachments';
@Component({
  selector: 'app-review-modal',
  imports: [...MATERIAL_UI, TextFieldModule, Alert, Attachments, FDatePipe, Modal, Pill, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `.stars { font-size: 1.4rem; letter-spacing: .1em; color: var(--brass); } .stars.low { color: var(--bad); } .quote { white-space: pre-wrap; margin: 0; padding: .8rem 1rem; border-inline-start: 3px solid var(--line); } .link { display: flex; gap: .5rem; align-items: center; } .link code { overflow-wrap: anywhere; flex: 1; }`,
  template: `
    <app-modal [heading]="heading()" [wide]="true" (closed)="closed.emit()">
      @if (review(); as r) {
        <div sub class="row">
          <app-pill [kind]="kind[r.status]">{{ 'rv.status.' + r.status | t }}</app-pill>
          @if (r.rating) { <span class="stars" [class.low]="low()" [attr.aria-label]="r.rating + ' / 5'">{{ stars() }}</span> }
          @if (r.noPhone) { <app-pill kind="bad">{{ 'rv.noPhone' | t }}</app-pill> }
        </div>
      }
      @if (loading()) { <p class="muted" role="status">{{ 'common.loading' | t }}</p> }
      @if (error()) { <app-alert kind="bad">{{ error() }}</app-alert> }

      @if (review(); as r) {
        <dl class="kv">
          <dt>{{ 'rv.f.order' | t }}</dt><dd class="mono">{{ r.orderNo }} · {{ r.customerName }}</dd>
          @if (r.teamName) { <dt>{{ 'rv.f.team' | t }}</dt><dd>{{ r.teamName }}</dd> }
          <dt>{{ 'rv.f.installed' | t }}</dt><dd>{{ r.installedOn | fdate }}</dd>
          @if (r.requestedAt) { <dt>{{ 'rv.f.requested' | t }}</dt><dd>{{ r.requestedAt | fdate }} · {{ 'rv.f.requests' | t }}: {{ r.requestCount }}</dd> }
          @if (r.expiresOn && !r.submittedAt) { <dt>{{ 'rv.f.expires' | t }}</dt><dd>{{ r.expiresOn | fdate }}</dd> }
          @if (r.submittedAt) {
            <dt>{{ 'rv.f.submitted' | t }}</dt><dd>{{ r.submittedAt | fdate }}</dd>
            <dt>{{ 'rv.f.displayName' | t }}</dt><dd>{{ r.displayName || '—' }}@if (r.city) { · {{ r.city }} }</dd>
            <dt>{{ 'rv.f.consent' | t }}</dt><dd><app-pill [kind]="r.consentPublish ? 'ok' : 'neutral'">{{ (r.consentPublish ? 'rv.consent' : 'rv.noConsent') | t }}</app-pill></dd>
          }
          @if (r.moderatedAt) { <dt>{{ 'rv.f.moderated' | t }}</dt><dd>{{ r.moderatedAt | fdate }}@if (r.moderationNote) { · {{ r.moderationNote }} }</dd> }
        </dl>
        @if (r.submittedAt) {
          <h3 class="sec">{{ 'rv.f.comment' | t }}</h3>
          @if (r.comment) { <blockquote class="quote">{{ r.comment }}</blockquote> } @else { <p class="muted">{{ 'rv.noComment' | t }}</p> }
        }
        <app-attachments ownerType="review" [ownerId]="r.id" [kinds]="['photo']" [heading]="'files.photos' | t" />
        <h3 class="sec">{{ 'rv.f.link' | t }}</h3>
        <div class="link"><code dir="ltr">{{ r.publicUrl }}</code><button matButton="outlined" type="button" (click)="copy()">{{ 'rv.copy' | t }}</button></div>

        @if (moderatable() && can('aftersales.edit')) {
          <mat-form-field class="full"><mat-label>{{ 'rv.f.note' | t }}</mat-label>
            <textarea matInput cdkTextareaAutosize cdkAutosizeMinRows="2" [attr.maxlength]="noteMax" [value]="note()" (input)="note.set(val($event))"></textarea>
            <mat-hint>{{ 'rv.noteHint' | t }}</mat-hint></mat-form-field>
        }
      }

      <ng-container foot>
        <span class="grow"></span>
        @if (review(); as r) {
          @if (resendable() && can('aftersales.create')) {
            <button matButton="outlined" type="button" [disabled]="busy()" (click)="request()">{{ (r.requestCount ? 'rv.act.resend' : 'rv.act.request') | t }}</button>
          }
          @if (moderatable() && can('aftersales.edit')) {
            @if (canHide()) { <button matButton="outlined" class="danger" type="button" [disabled]="busy()" (click)="act('hide')">{{ 'rv.act.hide' | t }}</button> }
            @if (canApprove()) { <button matButton="filled" type="button" [disabled]="busy()" (click)="act('approve')">{{ 'rv.act.approve' | t }}</button> }
          }
        }
        <button matButton="text" type="button" (click)="closed.emit()">{{ 'common.close' | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class ReviewModal implements OnInit {
  protected readonly can = permChecker();
  readonly reviewId = input.required<string>();
  readonly closed = output<void>();
  /** a change was saved (the caller refreshes what it shows) */
  readonly changed = output<void>();

  protected readonly i18n = inject(I18n);
  private readonly facade = inject(ReviewsFacade);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  protected readonly kind = REVIEW_KIND;
  protected readonly noteMax = NOTE_MAX;
  protected readonly review = signal<Review | null>(null);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly note = signal('');
  protected readonly heading = computed(() => this.i18n.t('rv.heading') + (this.review() ? ' ' + this.review()!.orderNo : ''));
  protected readonly stars = computed(() => { const n = this.review()?.rating ?? 0; return '★'.repeat(n) + '☆'.repeat(5 - n); });
  protected readonly low = computed(() => isLowRating(this.review()?.rating));
  protected readonly moderatable = computed(() => { const r = this.review(); return !!r && r.submittedAt !== null; });
  protected readonly canApprove = computed(() => { const r = this.review(); return !!r && canModerate(r.status, r.consentPublish, 'approve'); });
  protected readonly canHide = computed(() => { const r = this.review(); return !!r && canModerate(r.status, r.consentPublish, 'hide'); });
  protected readonly resendable = computed(() => { const r = this.review(); return !!r && canRequestAgain(r.status, r.requestCount); });

  async ngOnInit(): Promise<void> {
    this.loading.set(true);
    try { this.fill(await this.facade.review(this.reviewId())); } catch (e) { this.error.set(this.facade.errorText(e)); } finally { this.loading.set(false); }
  }

  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  private fill(r: Review): void { this.review.set(r); this.note.set(''); }

  /** a stale or moved record: read it again and tell the user */
  private async fail(e: unknown): Promise<void> {
    this.error.set(this.facade.errorText(e));
    const r = this.review();
    if (r && this.facade.isConflict(e)) { try { this.fill(await this.facade.review(r.id)); } catch { /* gone: the list refreshes */ } this.changed.emit(); }
  }

  protected async act(action: ReviewAction): Promise<void> {
    const r = this.review(); if (!r || this.busy()) return;
    if (action === 'hide' && r.status === 'approved' && !(await this.confirm.ask(this.i18n.t('rv.act.hideConfirm')))) return;
    this.busy.set(true); this.error.set('');
    try {
      this.fill(await this.facade.moderate(r, action, this.note()));
      this.toast.show(this.i18n.t(action === 'approve' ? 'rv.toast.approved' : 'rv.toast.hidden')); this.changed.emit();
    } catch (e) { await this.fail(e); } finally { this.busy.set(false); }
  }

  protected async request(): Promise<void> {
    const r = this.review(); if (!r || this.busy()) return;
    this.busy.set(true); this.error.set('');
    try {
      const x = await this.facade.requestForOrder(r.orderId);
      this.toast.show(this.i18n.t('rv.toast.requested', { n: x.requestCount }));
      this.fill(await this.facade.review(r.id)); this.changed.emit();
    } catch (e) { await this.fail(e); } finally { this.busy.set(false); }
  }

  protected async copy(): Promise<void> {
    const r = this.review(); if (!r) return;
    try { await navigator.clipboard.writeText(r.publicUrl); this.toast.show(this.i18n.t('rv.copied')); } catch { /* the link stays visible to copy by hand */ }
  }
}
