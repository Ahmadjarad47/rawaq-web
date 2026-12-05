import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { MatSort } from '@angular/material/sort';
import { MatPaginator } from '@angular/material/paginator';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { auditCsv, filterAudit } from '../../../domain/users/user';
import { Empty, MATERIAL_UI, Pill, PillKind, TPipe, tableSource } from '../../../shared/ui';
import { UsersFacade } from './users.facade';
import { dateToIso, downloadCsv, isoToDate } from './users.util';

@Component({
  selector: 'app-audit-tab',
  imports: [Empty, Pill, TPipe, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './users.shared.scss',
  template: `
    <div class="stack">
      <div class="toolbar">
        <mat-form-field class="search" subscriptSizing="dynamic">
          <mat-icon matPrefix svgIcon="search" />
          <input matInput type="search" [value]="q()" (input)="q.set(val($event)); reset()" [placeholder]="'users.audit.searchPh' | t" [attr.aria-label]="'common.search' | t" />
        </mat-form-field>
        <mat-form-field subscriptSizing="dynamic">
          <mat-select [value]="actor()" (selectionChange)="actor.set($event.value); reset()" [aria-label]="'users.audit.actor' | t">
            <mat-option value="">{{ 'users.audit.allActors' | t }}</mat-option>
            @for (u of actors(); track u.id) { <mat-option [value]="u.id">{{ u.name }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <mat-form-field subscriptSizing="dynamic">
          <mat-select [value]="action()" (selectionChange)="action.set($event.value); reset()" [aria-label]="'users.audit.action' | t">
            <mat-option value="">{{ 'users.audit.allActions' | t }}</mat-option>
            @for (a of actions(); track a) { <mat-option [value]="a">{{ 'users.act.' + a | t }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <mat-form-field subscriptSizing="dynamic">
          <mat-label>{{ 'users.audit.from' | t }}</mat-label>
          <input matInput [matDatepicker]="dpFrom" [value]="fromD()" (dateChange)="from.set(iso($event.value)); reset()" />
          <mat-datepicker-toggle matIconSuffix [for]="dpFrom" />
          <mat-datepicker #dpFrom />
        </mat-form-field>
        <mat-form-field subscriptSizing="dynamic">
          <mat-label>{{ 'users.audit.to' | t }}</mat-label>
          <input matInput [matDatepicker]="dpTo" [value]="toD()" (dateChange)="to.set(iso($event.value)); reset()" />
          <mat-datepicker-toggle matIconSuffix [for]="dpTo" />
          <mat-datepicker #dpTo />
        </mat-form-field>
        <span class="grow"></span>
        @if (f.canExport()) { <button matButton="outlined" type="button" (click)="exportCsv()" [disabled]="!list().length"><mat-icon svgIcon="download" /> {{ 'users.exportCsv' | t }}</button> }
      </div>
      @if (!list().length) {
        <div class="page"><app-empty icon="history" [title]="'users.audit.emptyTitle' | t" [text]="'users.audit.emptyText' | t" /></div>
      } @else {
        <div class="page flush">
          <div class="tbl"><table mat-table [dataSource]="ds" matSort>
            <ng-container matColumnDef="at">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>{{ 'common.date' | t }}</th>
              <td mat-cell *matCellDef="let e" class="mono">{{ f.dt(e.at) }}</td>
            </ng-container>
            <ng-container matColumnDef="actor">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>{{ 'users.audit.actor' | t }}</th>
              <td mat-cell *matCellDef="let e">{{ actorName(e.actorId) }}</td>
            </ng-container>
            <ng-container matColumnDef="action">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>{{ 'users.audit.action' | t }}</th>
              <td mat-cell *matCellDef="let e"><app-pill [kind]="kind(e.action)">{{ 'users.act.' + e.action | t }}</app-pill></td>
            </ng-container>
            <ng-container matColumnDef="target">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>{{ 'users.audit.target' | t }}</th>
              <td mat-cell *matCellDef="let e">{{ e.target }}</td>
            </ng-container>
            <ng-container matColumnDef="details">
              <th mat-header-cell *matHeaderCellDef>{{ 'users.audit.details' | t }}</th>
              <td mat-cell *matCellDef="let e" class="wrap">{{ e.details }}</td>
            </ng-container>
            <tr mat-header-row *matHeaderRowDef="cols"></tr>
            <tr mat-row *matRowDef="let e; columns: cols"></tr>
          </table></div>
          <mat-paginator [pageSize]="15" [pageSizeOptions]="[15, 30, 60]" showFirstLastButtons />
        </div>
      }
    </div>`,
})
export class AuditTab {
  protected readonly f = inject(UsersFacade);
  protected readonly i18n = inject(I18n);
  private readonly toast = inject(Toast);
  protected readonly q = signal('');
  protected readonly actor = signal('');
  protected readonly action = signal('');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly cols = ['at', 'actor', 'action', 'target', 'details'];
  protected readonly sort = viewChild(MatSort);
  protected readonly pager = viewChild(MatPaginator);
  protected readonly fromD = computed(() => isoToDate(this.from()));
  protected readonly toD = computed(() => isoToDate(this.to()));
  protected readonly actors = computed(() => this.f.users().filter((u) => this.f.audit().some((e) => e.actorId === u.id)));
  protected readonly actions = computed(() => [...new Set(this.f.audit().map((e) => e.action))].sort());
  protected readonly list = computed(() => filterAudit(this.f.audit(), { q: this.q(), actorId: this.actor(), action: this.action(), from: this.from(), to: this.to() }));
  protected readonly ds = tableSource(this.list, { sort: this.sort, paginator: this.pager, accessors: { actor: (e) => this.actorName(e.actorId), action: (e) => this.i18n.t('users.act.' + e.action) } });

  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected iso(d: Date | null): string { return dateToIso(d); }
  protected reset(): void { this.pager()?.firstPage(); }
  protected actorName(id: string): string { return this.f.userName(id) === id ? this.i18n.t('users.audit.anonymous') : this.f.userName(id); }
  protected kind(a: string): PillKind { return a.includes('failed') || a.includes('delete') || a.includes('suspend') || a.includes('revoke') ? 'bad' : a.startsWith('login') || a === 'logout' ? 'neutral' : a.includes('create') || a.includes('invite') ? 'ok' : 'info'; }
  protected exportCsv(): void {
    const header = ['common.date', 'users.audit.actor', 'users.audit.action', 'users.audit.target', 'users.audit.details'].map((k) => this.i18n.t(k));
    const rows = this.list().map((e) => ({ ...e, action: this.i18n.t('users.act.' + e.action) }));
    downloadCsv(auditCsv(rows, this.f.users().map((u) => ({ ...u, name: this.i18n.pick(u.name, u.nameEn) })), header), 'audit-log.csv');
    this.toast.show(this.i18n.t('users.exported'));
  }
}
