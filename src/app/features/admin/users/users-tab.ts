import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { User, UserSortKey, UserStatus, USER_STATUSES, departmentsOf, filterUsers, initialsOf, sortUsers, usersCsv } from '../../../domain/users/user';
import { Confirm, Empty, Icon, Pill, PillKind, TPipe } from '../../../shared/ui';
import { downloadCsv } from './users.util';
import { UsersFacade } from './users.facade';

const PAGE_SIZE = 10;
export const STATUS_KIND: Record<UserStatus, PillKind> = { active: 'ok', invited: 'info', suspended: 'warn', locked: 'bad' };

@Component({
  selector: 'app-users-tab',
  imports: [Empty, Icon, Pill, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './users.shared.scss',
  template: `
    <div class="stack">
      <div class="kpis four">
        <div class="kpi main"><small>{{ 'users.kpi.total' | t }}</small><strong>{{ f.users().length }}</strong><span>{{ 'users.kpi.roles' | t: { n: f.roles().length } }}</span></div>
        <div class="kpi"><small>{{ 'users.status.active' | t }}</small><strong>{{ count('active') }}</strong></div>
        <div class="kpi"><small>{{ 'users.status.invited' | t }}</small><strong>{{ count('invited') }}</strong></div>
        <div class="kpi accent"><small>{{ 'users.kpi.blocked' | t }}</small><strong>{{ count('suspended') + count('locked') }}</strong></div>
      </div>

      <div class="toolbar">
        <input type="search" [value]="q()" (input)="q.set($any($event.target).value); page.set(1)" [placeholder]="'users.searchPh' | t" [attr.aria-label]="'common.search' | t" />
        <select [value]="roleId()" (change)="roleId.set($any($event.target).value); page.set(1)" [attr.aria-label]="'users.col.role' | t">
          <option value="">{{ 'users.allRoles' | t }}</option>
          @for (r of f.roles(); track r.id) { <option [value]="r.id">{{ i18n.pick(r.name, r.nameEn) }}</option> }
        </select>
        <select [value]="status()" (change)="status.set($any($event.target).value); page.set(1)" [attr.aria-label]="'common.status' | t">
          <option value="">{{ 'users.allStatuses' | t }}</option>
          @for (s of statuses; track s) { <option [value]="s">{{ 'users.status.' + s | t }}</option> }
        </select>
        <select [value]="dept()" (change)="dept.set($any($event.target).value); page.set(1)" [attr.aria-label]="'users.col.dept' | t">
          <option value="">{{ 'users.allDepts' | t }}</option>
          @for (d of depts(); track d) { <option [value]="d">{{ d }}</option> }
        </select>
        <select [value]="sortKey()" (change)="sortKey.set($any($event.target).value)" [attr.aria-label]="'users.sort' | t">
          @for (k of sortKeys; track k) { <option [value]="k">{{ 'users.sort.' + k | t }}</option> }
        </select>
        <button class="btn" type="button" (click)="toggleDir()" [attr.aria-label]="'users.sort' | t">{{ sortDir() === 'asc' ? '↑' : '↓' }}</button>
        <span class="grow"></span>
        @if (f.canExport()) { <button class="btn" type="button" (click)="exportCsv()" [disabled]="!list().length"><app-icon name="download" [size]="16" /> {{ 'users.exportCsv' | t }}</button> }
        @if (f.canCreate()) { <button class="btn primary" type="button" (click)="create.emit()"><app-icon name="plus" [size]="18" /> {{ 'users.invite' | t }}</button> }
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
              <button class="btn sm" type="button" (click)="bulkStatus('active')">{{ 'users.activate' | t }}</button>
              <button class="btn sm" type="button" (click)="bulkStatus('suspended')">{{ 'users.suspend' | t }}</button>
              <select [value]="bulkRole()" (change)="bulkRole.set($any($event.target).value)" [attr.aria-label]="'users.col.role' | t">
                <option value="">{{ 'users.changeRole' | t }}…</option>
                @for (r of f.roles(); track r.id) { <option [value]="r.id">{{ i18n.pick(r.name, r.nameEn) }}</option> }
              </select>
              <button class="btn sm" type="button" [disabled]="!bulkRole()" (click)="applyBulkRole()">{{ 'users.apply' | t }}</button>
              @if (f.canDelete()) { <button class="btn sm danger" type="button" (click)="bulkDelete()">{{ 'common.delete' | t }}</button> }
              <button class="btn sm ghost right" type="button" (click)="selected.set(emptySet)">{{ 'users.clearSel' | t }}</button>
            </div>
          }
          <div class="tbl">
            <table>
              <thead><tr>
                @if (f.canEdit()) { <th class="chk"><input type="checkbox" [checked]="allOnPage()" (change)="togglePage($any($event.target).checked)" [attr.aria-label]="'users.selectPage' | t" /></th> }
                <th>{{ 'users.col.user' | t }}</th><th>{{ 'users.col.role' | t }}</th><th>{{ 'common.status' | t }}</th>
                <th>{{ 'users.col.dept' | t }}</th><th>{{ 'users.col.lastLogin' | t }}</th><th>{{ 'users.col.mfa' | t }}</th><th></th>
              </tr></thead>
              <tbody>
                @for (u of pageItems(); track u.id) {
                  <tr class="click" (click)="open.emit(u.id)">
                    @if (f.canEdit()) { <td class="chk" (click)="$event.stopPropagation()"><input type="checkbox" [checked]="selected().has(u.id)" (change)="toggle(u.id, $any($event.target).checked)" [attr.aria-label]="u.name" /></td> }
                    <td><div class="who"><span class="av" [style.background]="u.avatarColor" aria-hidden="true">{{ initials(u.name) }}</span>
                      <span><b>{{ i18n.pick(u.name, u.nameEn) }}</b><small dir="ltr">{{ u.email }}</small></span></div></td>
                    <td><span class="rolechip"><i class="dot" [style.background]="f.roleById(u.roleId)?.color"></i>{{ f.roleName(u.roleId) }}</span></td>
                    <td><app-pill [kind]="kind(u.status)">{{ 'users.status.' + u.status | t }}</app-pill></td>
                    <td>{{ u.department }}</td>
                    <td class="mono">{{ f.dt(u.lastLoginAt) }}</td>
                    <td>@if (u.mfaEnabled) { <span class="mfa-on">● {{ 'users.mfa.on' | t }}</span> } @else { <span class="mfa-off">○ {{ 'users.mfa.off' | t }}</span> }</td>
                    <td (click)="$event.stopPropagation()">
                      @if (f.canEdit()) { <button class="btn sm ghost" type="button" (click)="edit.emit(u.id)">{{ 'common.edit' | t }}</button> }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <div class="pager">
            <span class="muted">{{ 'users.range' | t: { from: from(), to: to(), n: list().length } }}</span>
            <span class="row">
              <button class="btn sm" type="button" [disabled]="curPage() <= 1" (click)="page.set(curPage() - 1)">{{ 'users.prev' | t }}</button>
              <span class="mono">{{ curPage() }} / {{ pages() }}</span>
              <button class="btn sm" type="button" [disabled]="curPage() >= pages()" (click)="page.set(curPage() + 1)">{{ 'users.next' | t }}</button>
            </span>
          </div>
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
  protected readonly page = signal(1);
  protected readonly selected = signal<Set<string>>(new Set());
  protected readonly bulkRole = signal('');

  protected readonly depts = computed(() => departmentsOf(this.f.users()));
  protected readonly list = computed(() =>
    sortUsers(filterUsers(this.f.users(), { q: this.q(), roleId: this.roleId(), status: this.status(), department: this.dept() }), this.sortKey(), this.sortDir(), this.f.roles(), this.i18n.lang()));
  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.list().length / PAGE_SIZE)));
  protected readonly curPage = computed(() => Math.min(this.page(), this.pages()));
  protected readonly pageItems = computed(() => this.list().slice((this.curPage() - 1) * PAGE_SIZE, this.curPage() * PAGE_SIZE));
  protected readonly from = computed(() => (this.list().length ? (this.curPage() - 1) * PAGE_SIZE + 1 : 0));
  protected readonly to = computed(() => Math.min(this.curPage() * PAGE_SIZE, this.list().length));
  protected readonly allOnPage = computed(() => !!this.pageItems().length && this.pageItems().every((u) => this.selected().has(u.id)));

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
  protected exportCsv(): void {
    const header = ['users.col.user', 'users.nameEn', 'users.email', 'common.phone', 'users.col.role', 'common.status', 'users.col.dept', 'users.jobTitle', 'users.col.lastLogin', 'users.col.mfa'].map((k) => this.i18n.t(k));
    const rows = this.list().map((u) => ({ ...u, status: this.i18n.t('users.status.' + u.status) as UserStatus }));
    downloadCsv(usersCsv(rows, this.f.roles().map((r) => ({ ...r, name: this.i18n.pick(r.name, r.nameEn) })), header), 'users.csv');
    this.toast.show(this.i18n.t('users.exported'));
  }
}
