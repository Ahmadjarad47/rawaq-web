import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { permChecker } from '../../../core/auth/can';
import { Toast } from '../../../core/toast.service';
import { ReviewRow } from '../../../domain/reviews/reviews';
import { MATERIAL_UI, Pill, TPipe } from '../../../shared/ui';
import { REVIEW_KIND } from './review-kind';
import { REVIEW_MESSAGES } from './reviews.i18n';
import { ReviewModal } from './review-modal';
import { ReviewsFacade } from './reviews.facade';

/** the stage index of "installed" (the order stages 0 to 5) */
const INSTALLED_STAGE = 5;

/**
 * "Customer review" of the order dialog (part 25): the status and the stars of the order's review, the review dialog, and "send a review request" for an installed order whose review was not answered.
 * It is only shown with the server and the `aftersales.view` permission, for an installed order that is not cancelled.
 */
@Component({
  selector: 'app-order-review',
  imports: [...MATERIAL_UI, Pill, ReviewModal, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `.stars { color: var(--brass); letter-spacing: .08em; } .stars.low { color: var(--bad); }`,
  template: `
    @if (visible()) {
      <section>
        <h3 class="sec">{{ 'rv.order.title' | t }}</h3>
        @if (row(); as r) {
          <dl class="kv">
            <dt>{{ 'rv.order.status' | t }}</dt><dd><app-pill [kind]="kind[r.status]">{{ 'rv.status.' + r.status | t }}</app-pill></dd>
            @if (r.rating) { <dt>{{ 'rv.order.rating' | t }}</dt><dd><span class="stars" [class.low]="r.rating <= 2">{{ '★'.repeat(r.rating) }}</span></dd> }
          </dl>
        } @else { <p class="muted">{{ 'rv.order.none' | t }}</p> }
        <div class="row">
          @if (row()) { <button matButton="outlined" type="button" (click)="open.set(true)">{{ 'rv.order.open' | t }}</button> }
          @if (canSend()) { <button matButton="outlined" type="button" [disabled]="busy()" (click)="send()">{{ 'rv.order.send' | t }}</button> }
        </div>
      </section>
      @if (open() && row(); as r) { <app-review-modal [reviewId]="r.id" (closed)="open.set(false)" (changed)="load()" /> }
    }`,
})
export class OrderReview implements OnInit {
  protected readonly can = permChecker();
  readonly orderId = input.required<string>();
  readonly orderNo = input.required<string>();
  readonly stage = input(0);
  readonly cancelled = input(false);
  private readonly facade = inject(ReviewsFacade);
  private readonly toast = inject(Toast);
  private readonly i18n = inject(I18n);
  protected readonly kind = REVIEW_KIND;
  protected readonly row = signal<ReviewRow | null>(null);
  protected readonly busy = signal(false);
  protected readonly open = signal(false);
  protected readonly visible = computed(() => this.facade.available && this.can('aftersales.view') && this.stage() === INSTALLED_STAGE && !this.cancelled());
  /** an installed order whose review was not answered can get its request sent (again); the API refuses a fourth message */
  protected readonly canSend = computed(() => this.can('aftersales.create') && (!this.row() || this.row()!.status === 'pending' || this.row()!.status === 'requested'));

  constructor() { this.i18n.add(REVIEW_MESSAGES); }
  ngOnInit(): void { void this.load(); }

  protected async load(): Promise<void> {
    if (!this.visible()) return;
    try { this.row.set(await this.facade.ofOrder(this.orderId(), this.orderNo())); } catch { /* the section just stays empty: the order dialog works without it */ }
  }

  protected async send(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const x = await this.facade.requestForOrder(this.orderId());
      this.toast.show(this.i18n.t('rv.toast.requested', { n: x.requestCount }));
      await this.load();
    } catch (e) { this.toast.show(this.facade.errorText(e), 5000); } finally { this.busy.set(false); }
  }
}
