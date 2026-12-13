import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, effect, inject, input, output, signal } from '@angular/core';
import { PageEvent } from '@angular/material/paginator';
import { debounced } from '../../../data/server-pager';
import { I18n } from '../../../core/i18n/i18n.service';
import { REVIEW_STATUSES, RATING_VALUES, ReviewRow, ReviewStatus, distributionBars, percent } from '../../../domain/reviews/reviews';
import { Empty, FDatePipe, MATERIAL_UI, Pill, PillKind, TPipe } from '../../../shared/ui';
import { REVIEW_KIND } from './review-kind';
import { REVIEW_MESSAGES } from './reviews.i18n';
import { ReviewModal } from './review-modal';
import { ReviewsFacade } from './reviews.facade';


/**
 * The reviews tab of `/admin/aftersales` (spec 25): summary cards (the average, the count, the response rate, the star distribution and the average of each team), a table filtered by status, stars, team and text,
 * and the review dialog. `reviewId` (from `?tab=reviews&review={id}`, the link of the low-rating notification) opens one review directly.
 */
@Component({
  selector: 'app-reviews-tab',
  imports: [Empty, FDatePipe, Pill, ReviewModal, TPipe, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .filters { max-inline-size: 100%; overflow-x: auto; }
    .filters b { margin-inline-start: .4rem; }
    .toolbar { flex-wrap: wrap; }
    .narrow { min-inline-size: 10.5rem; max-inline-size: 14rem; }
    .pane { padding-block-start: 1rem; }
    .stars { color: var(--brass); letter-spacing: .08em; white-space: nowrap; }
    .stars.low { color: var(--bad); }
    .dist { display: grid; gap: .25rem; }
    .dist div { display: grid; grid-template-columns: 2rem 1fr 2rem; gap: .5rem; align-items: center; font-size: .85rem; }
    .dist progress { inline-size: 100%; accent-color: var(--brass); }
    .teams { margin: 0; padding: 0; list-style: none; display: grid; gap: .25rem; font-size: .9rem; }
    .teams li { display: flex; justify-content: space-between; gap: 1rem; }
    .clip { max-inline-size: 22rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  `,
  template: `
    <div class="stack pane">
      <div class="kpis">
        <mat-card appearance="outlined" class="kpi main"><small>{{ 'rv.kpi.avg' | t }}</small><strong>{{ summary().average === null ? ('rv.kpi.none' | t) : summary().average!.toFixed(2) }}</strong></mat-card>
        <mat-card appearance="outlined" class="kpi"><small>{{ 'rv.kpi.count' | t }}</small><strong>{{ summary().count }}</strong></mat-card>
        <mat-card appearance="outlined" class="kpi"><small>{{ 'rv.kpi.rate' | t }}</small><strong>{{ rate() }}%</strong></mat-card>
        <mat-card appearance="outlined" class="kpi">
          <small>{{ 'rv.kpi.dist' | t }}</small>
          <div class="dist">@for (b of bars(); track b.stars) { <div><span>{{ b.stars }} ★</span><progress max="100" [value]="b.pct"></progress><span class="num">{{ b.n }}</span></div> }</div>
        </mat-card>
        @if (summary().byTeam.length) {
          <mat-card appearance="outlined" class="kpi">
            <small>{{ 'rv.kpi.byTeam' | t }}</small>
            <ul class="teams">@for (t of summary().byTeam; track t.teamId) { <li><span>{{ t.name }}</span><b>{{ t.average.toFixed(2) }} ({{ t.count }})</b></li> }</ul>
          </mat-card>
        }
      </div>

      <mat-button-toggle-group class="filters" [value]="status()" (change)="setStatus($event.value)" [hideSingleSelectionIndicator]="true" aria-label="status">
        <mat-button-toggle value="all">{{ 'rv.status.all' | t }}</mat-button-toggle>
        @for (s of statuses; track s) { <mat-button-toggle [value]="s">{{ 'rv.status.' + s | t }}</mat-button-toggle> }
      </mat-button-toggle-group>

      <div class="toolbar">
        <mat-form-field class="grow-field" subscriptSizing="dynamic">
          <mat-icon matIconPrefix svgIcon="search" />
          <input matInput type="search" [value]="q()" (input)="setQ($event)" [placeholder]="'rv.search' | t" [attr.aria-label]="'common.search' | t" />
        </mat-form-field>
        <mat-form-field class="narrow" subscriptSizing="dynamic">
          <mat-select [value]="rating()" (selectionChange)="setRating($event.value)" [attr.aria-label]="'rv.filter.rating' | t">
            <mat-option [value]="0">{{ 'rv.filter.allRatings' | t }}</mat-option>
            @for (n of ratings; track n) { <mat-option [value]="n">{{ 'rv.filter.stars' | t: { n } }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <mat-form-field class="narrow" subscriptSizing="dynamic">
          <mat-select [value]="team()" (selectionChange)="setTeam($event.value)" [attr.aria-label]="'rv.f.team' | t">
            <mat-option value="">{{ 'rv.filter.allTeams' | t }}</mat-option>
            @for (t of facade.teams(); track t.id) { <mat-option [value]="t.id">{{ i18n.pick(t.name, t.nameEn ?? t.name) }}</mat-option> }
          </mat-select>
        </mat-form-field>
        @if (filtered()) { <button matButton="text" type="button" (click)="clear()">{{ 'common.all' | t }}</button> }
      </div>

      @if (pager.loading()) { <mat-progress-bar mode="indeterminate" [attr.aria-label]="'common.loading' | t" /> }
      <section class="page flush">
        @if (pager.loadedOnce() && pager.total() === 0) {
          <app-empty icon="check" [title]="'rv.empty' | t" />
        } @else {
          <div class="tbl">
            <table mat-table [dataSource]="pager.rows()">
              <ng-container matColumnDef="order"><th mat-header-cell *matHeaderCellDef>{{ 'rv.col.order' | t }}</th><td mat-cell *matCellDef="let r"><b class="mono">{{ r.orderNo }}</b></td></ng-container>
              <ng-container matColumnDef="customer"><th mat-header-cell *matHeaderCellDef>{{ 'rv.col.customer' | t }}</th><td mat-cell *matCellDef="let r">{{ r.customerName }}@if (r.noPhone) { <br /><small class="muted">{{ 'rv.noPhone' | t }}</small> }</td></ng-container>
              <ng-container matColumnDef="team"><th mat-header-cell *matHeaderCellDef>{{ 'rv.col.team' | t }}</th><td mat-cell *matCellDef="let r">{{ r.teamName || '—' }}</td></ng-container>
              <ng-container matColumnDef="rating"><th mat-header-cell *matHeaderCellDef>{{ 'rv.col.rating' | t }}</th><td mat-cell *matCellDef="let r">@if (r.rating) { <span class="stars" [class.low]="r.rating <= 2">{{ '★'.repeat(r.rating) }}</span> } @else { — }</td></ng-container>
              <ng-container matColumnDef="comment"><th mat-header-cell *matHeaderCellDef>{{ 'rv.col.comment' | t }}</th><td mat-cell *matCellDef="let r"><span class="clip">{{ r.comment || '—' }}</span></td></ng-container>
              <ng-container matColumnDef="date"><th mat-header-cell *matHeaderCellDef>{{ 'rv.col.date' | t }}</th><td mat-cell *matCellDef="let r">{{ (r.submittedAt || r.requestedAt) ? ((r.submittedAt || r.requestedAt) | fdate) : '—' }}</td></ng-container>
              <ng-container matColumnDef="status"><th mat-header-cell *matHeaderCellDef>{{ 'rv.col.status' | t }}</th><td mat-cell *matCellDef="let r"><app-pill [kind]="kindOf(r.status)">{{ 'rv.status.' + r.status | t }}</app-pill></td></ng-container>
              <tr mat-header-row *matHeaderRowDef="cols"></tr>
              <tr mat-row *matRowDef="let r; columns: cols" class="click" tabindex="0" (click)="show(r)" (keydown.enter)="show(r)"></tr>
            </table>
          </div>
          <mat-paginator [length]="pager.total()" [pageIndex]="pager.pageIndex()" [pageSize]="pager.pageSize()" [pageSizeOptions]="[10, 25, 50]" (page)="onPage($event)" showFirstLastButtons />
        }
      </section>
    </div>
    @if (openId(); as id) { <app-review-modal [reviewId]="id" (closed)="close()" (changed)="facade.refresh()" /> }`,
})
export class ReviewsTab implements OnInit {
  protected readonly i18n = inject(I18n);
  protected readonly facade = inject(ReviewsFacade);
  protected readonly pager = this.facade.reviews;
  protected readonly summary = this.facade.summary;
  /** `?review={id}` of the notification: opens that review */
  readonly reviewId = input<string | null>(null);
  /** the review dialog was closed (the page clears `?review=`) */
  readonly dismissed = output<void>();
  protected readonly statuses = REVIEW_STATUSES;
  protected readonly ratings = RATING_VALUES;
  protected kindOf = (s: ReviewStatus): PillKind => REVIEW_KIND[s];
  protected readonly cols = ['order', 'customer', 'team', 'rating', 'comment', 'date', 'status'];
  protected readonly status = computed(() => this.pager.query().status);
  protected readonly rating = computed(() => this.pager.query().rating);
  protected readonly team = computed(() => this.pager.query().teamId);
  protected readonly q = signal(this.pager.query().q);
  protected readonly filtered = computed(() => { const f = this.pager.query(); return !!(f.rating || f.teamId || f.q.trim() || f.status !== 'all'); });
  protected readonly rate = computed(() => percent(this.summary().responseRate));
  protected readonly bars = computed(() => distributionBars(this.summary().distribution));
  protected readonly openId = signal<string | null>(null);
  private readonly search = debounced((q: string) => { void this.pager.setQuery({ q }); }, 300);

  constructor() {
    inject(I18n).add(REVIEW_MESSAGES);
    inject(DestroyRef).onDestroy(() => this.search.cancel());
    effect(() => { const id = this.reviewId(); if (id) this.openId.set(id); });
  }
  ngOnInit(): void { void this.facade.open(); }

  protected setStatus(v: ReviewStatus | 'all'): void { void this.pager.setQuery({ status: v }); }
  protected setRating(v: number): void { void this.pager.setQuery({ rating: v }); }
  protected setTeam(v: string): void { void this.pager.setQuery({ teamId: v }); }
  protected setQ(e: Event): void { const v = (e.target as HTMLInputElement).value; this.q.set(v); this.search(v); }
  protected onPage(e: PageEvent): void { void this.pager.setPage(e.pageIndex, e.pageSize); }
  protected clear(): void { this.q.set(''); void this.pager.setQuery({ status: 'all', rating: 0, teamId: '', q: '' }); }
  protected show(r: ReviewRow): void { this.openId.set(r.id); }
  protected close(): void { this.openId.set(null); this.dismissed.emit(); }
}
