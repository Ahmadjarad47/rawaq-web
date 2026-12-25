import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { MatSort } from '@angular/material/sort';
import { MatPaginator } from '@angular/material/paginator';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { AuditEntry, auditCsv, filterAudit } from '../../../domain/users/user';
import { documentErrorText } from '../../../data/http/document.service';
import { Empty, ExportFormat, ExportMenu, MATERIAL_UI, Pill, PillKind, TPipe, tableSource } from '../../../shared/ui';
import { UsersFacade } from './users.facade';
import { dateToIso, downloadCsv, isoToDate } from './users.util';

/** the security actions the API writes (docs/modules/01-identity.md, section 6) */
const KNOWN_ACTIONS = [
  'login', 'login.failed', 'logout', 'user.create', 'user.invite', 'user.update', 'user.delete', 'user.suspend', 'user.activate', 'user.unlock',
  'perm.override', 'password.reset', 'password.force', 'password.change', 'mfa.enable', 'mfa.disable', 'mfa.require', 'mfa.reset', 'mfa.recovery-codes', 'mfa.change.failed', 'session.revoke', 'role.create', 'role.update', 'role.delete',
];

@Component({
  selector: 'app-audit-tab',
  imports: [Empty, ExportMenu, Pill, TPipe, ...MATERIAL_UI],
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
            @for (a of actions(); track a) { <mat-option [value]="a">{{ label(a) }}</mat-option> }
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
        @if (f.canExport()) { <app-export-menu [disabled]="!list().length" [busy]="exporting()" (picked)="exportAs($event)" /> }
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
              <td mat-cell *matCellDef="let e">{{ actorName(e) }}</td>
            </ng-container>
            <ng-container matColumnDef="action">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>{{ 'users.audit.action' | t }}</th>
              <td mat-cell *matCellDef="let e"><app-pill [kind]="kind(e.action)">{{ label(e.action) }}</app-pill></td>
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
          @if (f.http) {
            <div class="more">
              <small class="muted">{{ 'users.audit.loaded' | t: { n: list().length } }}</small>
              @if (f.auditHasMore()) { <button matButton="outlined" type="button" [disabled]="f.auditLoading()" (click)="more()">{{ 'users.audit.more' | t }}</button> }
            </div>
          }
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
  /** http: any user can be an actor (the server filters); mock: the ones with entries */
  protected readonly actors = computed(() => this.f.http ? this.f.users() : this.f.users().filter((u) => this.f.audit().some((e) => e.actorId === u.id)));
  protected readonly actions = computed(() => [...new Set([...(this.f.http ? KNOWN_ACTIONS : []), ...this.f.audit().map((e) => e.action)])].sort());
  /** http: the server already applied every filter (day bounds are Kuwait days there); mock: filter the local list */
  protected readonly list = computed(() => this.f.http ? this.f.audit() : filterAudit(this.f.audit(), this.filter()));
  private readonly filter = computed(() => ({ q: this.q(), actorId: this.actor(), action: this.action(), from: this.from(), to: this.to() }));
  private timer?: ReturnType<typeof setTimeout>;
  protected readonly ds = tableSource(this.list, { sort: this.sort, paginator: this.pager, accessors: { actor: (e) => this.actorName(e), action: (e) => this.label(e.action) } });

  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected iso(d: Date | null): string { return dateToIso(d); }
  /** a filter changed: first page again; http also re-queries the server (debounced while typing) */
  protected reset(): void {
    this.pager()?.firstPage();
    if (!this.f.http) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.reload(), 300);
  }
  private async reload(): Promise<void> { const r = await this.f.loadAudit(this.filter()); if (r) this.toast.show(this.i18n.t(r), 3600); }
  protected async more(): Promise<void> { const r = await this.f.loadMoreAudit(); if (r) this.toast.show(this.i18n.t(r), 3600); }
  protected label(a: string): string { const k = 'users.act.' + a; const t = this.i18n.t(k); return t === k ? a : t; }
  protected actorName(e: AuditEntry): string {
    if (e.actorName) return e.actorName;
    return !e.actorId || this.f.userName(e.actorId) === e.actorId ? this.i18n.t('users.audit.anonymous') : this.f.userName(e.actorId);
  }
  protected kind(a: string): PillKind { return a.includes('failed') || a.includes('delete') || a.includes('suspend') || a.includes('revoke') ? 'bad' : a.startsWith('login') || a === 'logout' ? 'neutral' : a.includes('create') || a.includes('invite') ? 'ok' : 'info'; }
  protected readonly exporting = signal(false);
  /** the export menu: Excel (the server's styled file; needs both dates like the CSV) or the CSV */
  protected async exportAs(format: ExportFormat): Promise<void> {
    if (format === 'csv') { await this.exportCsv(); return; }
    if (this.exporting()) return;
    this.exporting.set(true);
    try {
      const r = await this.f.exportAuditXlsx(this.filter());
      this.toast.show(this.i18n.t(r === false ? 'users.audit.needRange' : 'users.exported'), r === false ? 4000 : 2400);
    } catch (e) { this.toast.show(documentErrorText(e, this.i18n), 4000); } finally { this.exporting.set(false); }
  }
  private async exportCsv(): Promise<void> {
    const server = await this.f.exportAuditCsv(this.filter());
    if (server) { downloadCsv(server, 'audit-log.csv'); this.toast.show(this.i18n.t('users.exported')); return; }
    const header = ['common.date', 'users.audit.actor', 'users.audit.action', 'users.audit.target', 'users.audit.details'].map((k) => this.i18n.t(k));
    const rows = this.list().map((e) => ({ ...e, action: this.label(e.action) }));
    downloadCsv(auditCsv(rows, this.f.users().map((u) => ({ ...u, name: this.i18n.pick(u.name, u.nameEn) })), header), 'audit-log.csv');
    this.toast.show(this.i18n.t('users.exported'));
  }
}
