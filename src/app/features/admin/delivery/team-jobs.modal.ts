import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { PageEvent } from '@angular/material/paginator';
import { Router } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { TeamPerformanceApi } from '../../../data/http/team-performance.api';
import { TeamJobItem, TeamPerformanceRow } from '../../../domain/delivery/team-performance';
import { Alert, Empty, FDatePipe, MATERIAL_UI, Modal, Pill, PillKind, TPipe } from '../../../shared/ui';
import { MESSAGES } from './team-performance.i18n';
import { TeamPerformanceFacade } from './team-performance.facade';

const PAGE_SIZE = 10;

/** One team's jobs in the period (the side panel of the team performance tab): each with its first and current day, the completion day, on time or late, and how many times it was moved or failed; a link to the order. */
@Component({
  selector: 'app-team-jobs-modal',
  imports: [...MATERIAL_UI, Modal, Alert, Empty, Pill, FDatePipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .members { margin: 0 0 .75rem; font-size: .85rem; }
    .moves { display: flex; gap: .25rem; flex-wrap: wrap; }
    .num { text-align: end; }
    tr.clickable { cursor: pointer; }
  `,
  template: `
    <app-modal size="xl" [heading]="'tp.teamJobs' | t: { name: name() }" (closed)="closed.emit()">
      <span sub>{{ 'tp.teamJobsSub' | t: { from: from(), to: to(), n: total() } }}</span>
      <div class="stack">
        @if (row().members.length) { <p class="members muted">{{ 'tp.job.members' | t }}: {{ row().members.join('، ') }}</p> }
        @if (failed()) {
          <app-alert kind="bad">{{ 'tp.failed' | t }}</app-alert>
        } @else if (loading() && !items().length) {
          <p class="muted" role="status">{{ 'tp.loading' | t }}</p>
        } @else if (!items().length) {
          <app-empty icon="delivery" [title]="'tp.job.empty' | t" />
        } @else {
          <div class="tbl">
            <table mat-table [dataSource]="items()">
              <ng-container matColumnDef="order">
                <th mat-header-cell *matHeaderCellDef>{{ 'tp.job.order' | t }}</th>
                <td mat-cell *matCellDef="let j"><b class="mono">{{ j.orderNo }}</b><br /><small class="muted">{{ 'delivery.kind.' + j.kind | t }}</small></td>
              </ng-container>
              <ng-container matColumnDef="customer">
                <th mat-header-cell *matHeaderCellDef>{{ 'tp.job.customer' | t }}</th>
                <td mat-cell *matCellDef="let j" class="wrap">{{ j.customerName }}</td>
              </ng-container>
              <ng-container matColumnDef="first">
                <th mat-header-cell *matHeaderCellDef>{{ 'tp.job.first' | t }}</th>
                <td mat-cell *matCellDef="let j">{{ j.firstJobDate | fdate }}</td>
              </ng-container>
              <ng-container matColumnDef="current">
                <th mat-header-cell *matHeaderCellDef>{{ 'tp.job.current' | t }}</th>
                <td mat-cell *matCellDef="let j">{{ j.jobDate | fdate }}</td>
              </ng-container>
              <ng-container matColumnDef="completed">
                <th mat-header-cell *matHeaderCellDef>{{ 'tp.job.completed' | t }}</th>
                <td mat-cell *matCellDef="let j">@if (j.completedAt) { {{ j.completedAt | fdate }} } @else { <span class="muted">—</span> }</td>
              </ng-container>
              <ng-container matColumnDef="status">
                <th mat-header-cell *matHeaderCellDef>{{ 'tp.job.status' | t }}</th>
                <td mat-cell *matCellDef="let j"><app-pill [kind]="statusKind(j)">{{ statusText(j) }}</app-pill></td>
              </ng-container>
              <ng-container matColumnDef="onTime">
                <th mat-header-cell *matHeaderCellDef>{{ 'tp.job.onTime' | t }}</th>
                <td mat-cell *matCellDef="let j">
                  @if (j.onTime === null) { <span class="muted">—</span> } @else { <app-pill [kind]="j.onTime ? 'ok' : 'bad'">{{ (j.onTime ? 'tp.job.onTimeYes' : 'tp.job.onTimeNo') | t }}</app-pill> }
                </td>
              </ng-container>
              <ng-container matColumnDef="moves">
                <th mat-header-cell *matHeaderCellDef>{{ 'tp.job.moves' | t }}</th>
                <td mat-cell *matCellDef="let j"><div class="moves">
                  @if (!j.rescheduleCount && !j.failCount) { <span class="muted">—</span> }
                  @if (j.rescheduleCount) { <app-pill kind="warn">{{ 'tp.job.reschedules' | t: { n: j.rescheduleCount } }}</app-pill> }
                  @if (j.failCount) { <app-pill kind="bad">{{ 'tp.job.fails' | t: { n: j.failCount } }}</app-pill> }
                </div></td>
              </ng-container>
              <tr mat-header-row *matHeaderRowDef="cols"></tr>
              <tr mat-row class="clickable" tabindex="0" *matRowDef="let j; columns: cols" [attr.aria-label]="('tp.job.open' | t) + ' ' + j.orderNo" (click)="openOrder(j)" (keydown.enter)="openOrder(j)"></tr>
            </table>
            <mat-paginator [length]="total()" [pageSize]="pageSize" [pageIndex]="page()" [hidePageSize]="true" (page)="paged($event)" showFirstLastButtons />
          </div>
        }
      </div>
    </app-modal>`,
})
export class TeamJobsModal {
  private readonly api = inject(TeamPerformanceApi);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18n);
  private readonly facade = inject(TeamPerformanceFacade);
  readonly row = input.required<TeamPerformanceRow>();
  readonly from = input.required<string>();
  readonly to = input.required<string>();
  readonly closed = output<void>();

  protected readonly cols = ['order', 'customer', 'first', 'current', 'completed', 'status', 'onTime', 'moves'];
  protected readonly pageSize = PAGE_SIZE;
  protected readonly items = signal<TeamJobItem[]>([]);
  protected readonly total = signal(0);
  protected readonly page = signal(0);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly name = computed(() => this.i18n.pick(this.row().name, this.row().nameEn ?? this.row().name));
  private seq = 0;

  constructor() {
    this.i18n.add(MESSAGES);
    // the team, the period, the page and a live refresh of the report all read the list again
    effect(() => {
      this.row().teamId; this.from(); this.to(); this.page(); this.facade.tick();
      untracked(() => void this.load());
    });
  }

  private async load(): Promise<void> {
    const n = ++this.seq;
    this.loading.set(true);
    try {
      const r = await this.api.teamJobs(this.row().teamId, { from: this.from(), to: this.to(), page: this.page() + 1, pageSize: PAGE_SIZE });
      if (n !== this.seq) return;
      this.items.set(r.items); this.total.set(r.total); this.failed.set(false);
    } catch { if (n === this.seq) this.failed.set(true); } finally { if (n === this.seq) this.loading.set(false); }
  }

  protected paged(e: PageEvent): void { this.page.set(e.pageIndex); }
  protected statusText(j: TeamJobItem): string { return this.i18n.t('delivery.status.' + j.status.replace(/-/g, '_')); }
  protected statusKind(j: TeamJobItem): PillKind { return j.status === 'done' ? 'ok' : j.status === 'failed' ? 'bad' : j.status === 'on-the-way' ? 'info' : 'neutral'; }
  protected openOrder(j: TeamJobItem): void { void this.router.navigate(['/admin/orders'], { queryParams: { open: j.orderId } }); this.closed.emit(); }
}
