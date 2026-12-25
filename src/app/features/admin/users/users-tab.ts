import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { PageEvent } from '@angular/material/paginator';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { User, UserSortKey, UserStatus, USER_STATUSES, departmentsOf, filterUsers, initialsOf, sortUsers, usersCsv } from '../../../domain/users/user';
import { documentErrorText } from '../../../data/http/document.service';
import { Confirm, Empty, ExportFormat, ExportMenu, MATERIAL_UI, Pill, PillKind, TPipe, tableSource } from '../../../shared/ui';
import { downloadCsv, mfaKey } from './users.util';
import { UsersFacade } from './users.facade';

export const STATUS_KIND: Record<UserStatus, PillKind> = { active: 'ok', invited: 'info', suspended: 'warn', locked: 'bad' };

@Component({
  selector: 'app-users-tab',
  imports: [Empty, ExportMenu, Pill, TPipe, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './users.shared.scss',
  template: `
    <div class="stack">
      <div class="kpis four">
        <mat-card appearance="outlined" class="kpi main"><small>{{ 'users.kpi.total' | t }}</small><strong>{{ f.users().length }}</strong><span>{{ 'users.kpi.roles' | t: { n: f.roles().length } }}</span></mat-card>
        <mat-card appearance="outlined" class="kpi"><small>{{ 'users.status.active' | t }}</small><strong>{{ count('active') }}</strong></mat-card>
        <mat-card appearance="outlined" class="kpi"><small>{{ 'users.status.invited' | t }}</small><strong>{{ count('invited') }}</strong></mat-card>
        <mat-card appearance="outlined" class="kpi accent"><small>{{ 'users.kpi.blocked' | t }}</small><strong>{{ count('suspended') + count('locked') }}</strong></mat-card>
      </div>

      <div class="toolbar">
        <mat-form-field class="search" subscriptSizing="dynamic">
          <mat-icon matPrefix svgIcon="search" />
          <input matInput type="search" [value]="q()" (input)="q.set(val($event)); pageIndex.set(0)" [placeholder]="'users.searchPh' | t" [attr.aria-label]="'common.search' | t" />
        </mat-form-field>
        <mat-form-field subscriptSizing="dynamic">
          <mat-select [value]="roleId()" (selectionChange)="roleId.set($event.value); pageIndex.set(0)" [aria-label]="'users.col.role' | t">
            <mat-option value="">{{ 'users.allRoles' | t }}</mat-option>
            @for (r of f.roles(); track r.id) { <mat-option [value]="r.id">{{ i18n.pick(r.name, r.nameEn) }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <mat-form-field subscriptSizing="dynamic">
          <mat-select [value]="status()" (selectionChange)="status.set($event.value); pageIndex.set(0)" [aria-label]="'common.status' | t">
            <mat-option value="">{{ 'users.allStatuses' | t }}</mat-option>
            @for (s of statuses; track s) { <mat-option [value]="s">{{ 'users.status.' + s | t }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <mat-form-field subscriptSizing="dynamic">
          <mat-select [value]="dept()" (selectionChange)="dept.set($event.value); pageIndex.set(0)" [aria-label]="'users.col.dept' | t">
            <mat-option value="">{{ 'users.allDepts' | t }}</mat-option>
            @for (d of depts(); track d) { <mat-option [value]="d">{{ d }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <mat-form-field subscriptSizing="dynamic">
          <mat-select [value]="sortKey()" (selectionChange)="sortKey.set($event.value)" [aria-label]="'users.sort' | t">
            @for (k of sortKeys; track k) { <mat-option [value]="k">{{ 'users.sort.' + k | t }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <button matIconButton type="button" (click)="toggleDir()" [attr.aria-label]="'users.sortDir.' + sortDir() | t" [matTooltip]="'users.sortDir.' + sortDir() | t"><mat-icon [svgIcon]="sortDir() === 'asc' ? 'chevron-up' : 'chevron-down'" /></button>
        <span class="grow"></span>
        @if (f.canExport()) { <app-export-menu [disabled]="!list().length" [busy]="exporting()" (picked)="exportAs($event)" /> }
        @if (f.canCreate()) { <button matButton="filled" type="button" (click)="create.emit()"><mat-icon svgIcon="plus" /> {{ 'users.invite' | t }}</button> }
      </div>

      @if (!f.users().length) {
        <div class="page"><app-empty icon="users" [title]="'users.emptyTitle' | t" [text]="'users.emptyText' | t" /></div>
      } @else if (!list().length) {
        <div class="page"><app-empty icon="search" [title]="'users.noMatchTitle' | t" [text]="'users.noMatchText' | t" /></div>
      } @else {
        <div class="page flush">
          @if (selected().size && f.canEdit()) {
            <div class="bulk" role="region" [attr.aria-label]="'users.bulk' | t">
              <b>{{ 'users.selected' | t: { n: selected().size } }}</b>
              <button matButton="outlined" type="button" (click)="bulkStatus('active')">{{ 'users.activate' | t }}</button>
              <button matButton="outlined" type="button" (click)="bulkStatus('suspended')">{{ 'users.suspend' | t }}</button>
              <mat-form-field subscriptSizing="dynamic">
                <mat-select [value]="bulkRole()" (selectionChange)="bulkRole.set($event.value)" [aria-label]="'users.col.role' | t">
                  <mat-option value="">{{ 'users.changeRole' | t }}…</mat-option>
                  @for (r of f.roles(); track r.id) { <mat-option [value]="r.id">{{ i18n.pick(r.name, r.nameEn) }}</mat-option> }
                </mat-select>
              </mat-form-field>
              <button matButton="outlined" type="button" [disabled]="!bulkRole()" (click)="applyBulkRole()">{{ 'users.apply' | t }}</button>
              @if (f.canDelete()) { <button matButton="outlined" class="danger" type="button" (click)="bulkDelete()">{{ 'common.delete' | t }}</button> }
              <button matButton="text" class="right" type="button" (click)="selected.set(emptySet)">{{ 'users.clearSel' | t }}</button>
            </div>
          }
          <div class="tbl">
            <table mat-table [dataSource]="ds">
              <ng-container matColumnDef="chk">
                <th mat-header-cell *matHeaderCellDef class="chk"><mat-checkbox [checked]="allOnPage()" [indeterminate]="somePage()" (change)="togglePage($event.checked)" [aria-label]="'users.selectPage' | t" /></th>
                <td mat-cell *matCellDef="let u" class="chk" (click)="$event.stopPropagation()"><mat-checkbox [checked]="selected().has(u.id)" (change)="toggle(u.id, $event.checked)" [aria-label]="u.name" /></td>
              </ng-container>
              <ng-container matColumnDef="user">
                <th mat-header-cell *matHeaderCellDef>{{ 'users.col.user' | t }}</th>
                <td mat-cell *matCellDef="let u"><div class="who"><span class="av" [style.background]="u.avatarColor" aria-hidden="true">{{ initials(u.name) }}</span>
                  <span><b>{{ i18n.pick(u.name, u.nameEn) }}</b><small dir="ltr">{{ u.email }}</small></span></div></td>
              </ng-container>
              <ng-container matColumnDef="role">
                <th mat-header-cell *matHeaderCellDef>{{ 'users.col.role' | t }}</th>
                <td mat-cell *matCellDef="let u"><span class="rolechip"><i class="dot" [style.background]="f.roleById(u.roleId)?.color"></i>{{ f.roleName(u.roleId) }}</span></td>
              </ng-container>
              <ng-container matColumnDef="status">
                <th mat-header-cell *matHeaderCellDef>{{ 'common.status' | t }}</th>
                <td mat-cell *matCellDef="let u"><app-pill [kind]="kind(u.status)">{{ 'users.status.' + u.status | t }}</app-pill></td>
              </ng-container>
              <ng-container matColumnDef="dept">
                <th mat-header-cell *matHeaderCellDef>{{ 'users.col.dept' | t }}</th>
                <td mat-cell *matCellDef="let u">{{ u.department }}</td>
              </ng-container>
              <ng-container matColumnDef="lastLogin">
                <th mat-header-cell *matHeaderCellDef>{{ 'users.col.lastLogin' | t }}</th>
                <td mat-cell *matCellDef="let u" class="mono">{{ f.dt(u.lastLoginAt) }}</td>
              </ng-container>
              <ng-container matColumnDef="mfa">
                <th mat-header-cell *matHeaderCellDef>{{ 'users.col.mfa' | t }}</th>
                <td mat-cell *matCellDef="let u">@if (u.mfaEnabled) { <span class="mfa-on">● {{ 'users.mfa.on' | t }}</span> } @else { <span class="mfa-off">○ {{ mfaKey(u) | t }}</span> }</td>
              </ng-container>
              <ng-container matColumnDef="act">
                <th mat-header-cell *matHeaderCellDef></th>
                <td mat-cell *matCellDef="let u" (click)="$event.stopPropagation()">
                  @if (f.canEdit()) { <button matButton="text" type="button" (click)="edit.emit(u.id)">{{ 'common.edit' | t }}</button> }
                </td>
              </ng-container>
              <tr mat-header-row *matHeaderRowDef="cols()"></tr>
              <tr mat-row class="click" tabindex="0" *matRowDef="let u; columns: cols()" (click)="open.emit(u.id)" (keydown.enter)="open.emit(u.id)"></tr>
            </table>
          </div>
          <mat-paginator [length]="list().length" [pageIndex]="curPage()" [pageSize]="pageSize()" [pageSizeOptions]="[10, 25, 50]" showFirstLastButtons (page)="onPage($event)" />
        </div>
      }
    </div>`,
})
export class UsersTab {
  protected readonly f = inject(UsersFacade);
  protected readonly i18n = inject(I18n);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  readonly open = output<string>();
  readonly edit = output<string>();
  readonly create = output<void>();

  protected readonly statuses = USER_STATUSES;
  protected readonly sortKeys: UserSortKey[] = ['name', 'role', 'status', 'lastLogin', 'createdAt'];
  protected readonly emptySet = new Set<string>();
  protected readonly initials = initialsOf;
  protected readonly q = signal('');
  protected readonly roleId = signal('');
  protected readonly status = signal('');
  protected readonly dept = signal('');
  protected readonly sortKey = signal<UserSortKey>('name');
  protected readonly sortDir = signal<'asc' | 'desc'>('asc');
  protected readonly pageIndex = signal(0);
  protected readonly pageSize = signal(10);
  protected readonly selected = signal<Set<string>>(new Set());
  protected readonly bulkRole = signal('');

  protected readonly depts = computed(() => departmentsOf(this.f.users()));
  protected readonly list = computed(() =>
    sortUsers(filterUsers(this.f.users(), { q: this.q(), roleId: this.roleId(), status: this.status(), department: this.dept() }), this.sortKey(), this.sortDir(), this.f.roles(), this.i18n.lang()));
  protected readonly curPage = computed(() => Math.min(this.pageIndex(), Math.max(0, Math.ceil(this.list().length / this.pageSize()) - 1)));
  protected readonly pageItems = computed(() => this.list().slice(this.curPage() * this.pageSize(), (this.curPage() + 1) * this.pageSize()));
  protected readonly ds = tableSource(this.pageItems);
  protected readonly mfaKey = mfaKey;
  protected readonly cols = computed(() => [...(this.f.canEdit() ? ['chk'] : []), 'user', 'role', 'status', 'dept', 'lastLogin', 'mfa', 'act']);
  protected readonly allOnPage = computed(() => !!this.pageItems().length && this.pageItems().every((u) => this.selected().has(u.id)));
  protected readonly somePage = computed(() => !this.allOnPage() && this.pageItems().some((u) => this.selected().has(u.id)));

  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected onPage(e: PageEvent): void { this.pageSize.set(e.pageSize); this.pageIndex.set(e.pageIndex); }
  protected count(s: UserStatus): number { return this.f.users().filter((u) => u.status === s).length; }
  protected kind(s: UserStatus): PillKind { return STATUS_KIND[s]; }
  protected toggleDir(): void { this.sortDir.update((d) => (d === 'asc' ? 'desc' : 'asc')); }
  protected toggle(id: string, on: boolean): void { this.selected.update((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; }); }
  protected togglePage(on: boolean): void { this.selected.update((s) => { const n = new Set(s); for (const u of this.pageItems()) { if (on) n.add(u.id); else n.delete(u.id); } return n; }); }
  private selectedUsers(): User[] { return this.f.users().filter((u) => this.selected().has(u.id)); }

  private report(done: number, refused: string[]): void {
    this.toast.show(refused.length ? this.i18n.t('users.bulkResult', { done, skipped: refused.length }) + ' — ' + this.i18n.t(refused[0]) : this.i18n.t('users.bulkDone', { n: done }), 3600);
    this.selected.set(new Set());
  }
  protected async bulkStatus(status: UserStatus): Promise<void> {
    let done = 0; const refused: string[] = [];
    for (const u of this.selectedUsers()) { const r = await this.f.setStatus(u, status); if (r) refused.push(r); else done++; }
    this.report(done, refused);
  }
  protected async applyBulkRole(): Promise<void> {
    const role = this.bulkRole(); if (!role) return;
    let done = 0; const refused: string[] = [];
    for (const u of this.selectedUsers()) { const r = await this.f.changeRole(u, role); if (r) refused.push(r); else done++; }
    this.bulkRole.set('');
    this.report(done, refused);
  }
  protected async bulkDelete(): Promise<void> {
    const sel = this.selectedUsers();
    if (!(await this.confirm.ask(this.i18n.t('users.confirmBulkDelete', { n: sel.length })))) return;
    let done = 0; const refused: string[] = [];
    for (const u of sel) { const r = await this.f.removeUser(u); if (r) refused.push(r); else done++; }
    this.report(done, refused);
  }
  protected readonly exporting = signal(false);
  /** the export menu: Excel (the server's styled file for the screen's filters; the demo has none) or the CSV */
  protected async exportAs(format: ExportFormat): Promise<void> {
    if (format === 'csv') { this.exportCsv(); return; }
    if (this.exporting()) return;
    this.exporting.set(true);
    try {
      await this.f.exportUsersXlsx({ q: this.q(), roleId: this.roleId(), status: this.status(), department: this.dept() });
      this.toast.show(this.i18n.t('users.exported'));
    } catch (e) { this.toast.show(documentErrorText(e, this.i18n), 4000); } finally { this.exporting.set(false); }
  }
  private exportCsv(): void {
    const header = ['users.col.user', 'users.nameEn', 'users.email', 'common.phone', 'users.col.role', 'common.status', 'users.col.dept', 'users.jobTitle', 'users.col.lastLogin', 'users.col.mfa'].map((k) => this.i18n.t(k));
    const rows = this.list().map((u) => ({ ...u, status: this.i18n.t('users.status.' + u.status) as UserStatus }));
    downloadCsv(usersCsv(rows, this.f.roles().map((r) => ({ ...r, name: this.i18n.pick(r.name, r.nameEn) })), header), 'users.csv');
    this.toast.show(this.i18n.t('users.exported'));
  }
}
