import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import {
  OverrideState, PERM_ACTIONS, PERM_MODULES, PermKey, UserStatus, effectivePermissions, initialsOf, overrideOf, permKey,
} from '../../../domain/users/user';
import { Alert, Confirm, MATERIAL_UI, Modal, Pill, PillKind, TPipe, tableSource } from '../../../shared/ui';
import { STATUS_KIND } from './users-tab';
import { UsersFacade } from './users.facade';
import { copyText } from './users.util';

type DTab = 'profile' | 'permissions' | 'security' | 'activity' | 'sessions';

@Component({
  selector: 'app-user-detail',
  imports: [Modal, Pill, Alert, TPipe, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './users.shared.scss',
  template: `
    @if (user(); as u) {
      <app-modal [heading]="i18n.pick(u.name, u.nameEn)" [wide]="true" (closed)="closed.emit()">
        <div sub class="who">
          <span class="av lg" [style.background]="u.avatarColor" aria-hidden="true">{{ initials(u.name) }}</span>
          <span>
            <span class="row"><app-pill [kind]="kind(u.status)">{{ 'users.status.' + u.status | t }}</app-pill>
              <span class="rolechip"><i class="dot" [style.background]="f.roleById(u.roleId)?.color"></i>{{ f.roleName(u.roleId) }}</span></span>
            <small dir="ltr">{{ u.email }}</small>
          </span>
        </div>
        <mat-tab-group [selectedIndex]="tabs().indexOf(tab())" (selectedIndexChange)="tab.set(tabs()[$event])" animationDuration="0ms" [attr.aria-label]="i18n.pick(u.name, u.nameEn)">
          @for (t of tabs(); track t) {
            <mat-tab [label]="'users.tab.' + t | t">
              <ng-template matTabContent>
                <div class="tab-body">
        @switch (t) {
          @case ('profile') {
            <div class="kvs">
              <div><small>{{ 'users.nameAr' | t }}</small><b>{{ u.name }}</b></div>
              <div><small>{{ 'users.nameEn' | t }}</small><b dir="ltr">{{ u.nameEn || '—' }}</b></div>
              <div><small>{{ 'users.email' | t }}</small><b dir="ltr">{{ u.email }}</b></div>
              <div><small>{{ 'common.phone' | t }}</small><b dir="ltr">{{ u.phone }}</b></div>
              <div><small>{{ 'users.col.dept' | t }}</small><b>{{ u.department || '—' }}</b></div>
              <div><small>{{ 'users.jobTitle' | t }}</small><b>{{ u.jobTitle || '—' }}</b></div>
              <div><small>{{ 'users.col.lastLogin' | t }}</small><b>{{ f.dt(u.lastLoginAt) }}</b></div>
              <div><small>{{ 'users.createdAt' | t }}</small><b>{{ f.d(u.createdAt + 'T00:00:00') }}</b></div>
              <div><small>{{ 'users.col.mfa' | t }}</small><b>{{ (u.mfaEnabled ? 'users.mfa.on' : 'users.mfa.off') | t }}</b></div>
              <div><small>{{ 'users.failedLogins' | t }}</small><b>{{ u.failedLogins }}</b></div>
              @if (u.notes) { <div class="span2" style="grid-column: 1 / -1"><small>{{ 'common.notes' | t }}</small><b>{{ u.notes }}</b></div> }
            </div>
            @if (f.canEdit()) {
              <div class="row" style="margin-block-start: 1rem">
                <button matButton="outlined" type="button" (click)="edit.emit(u.id)">{{ 'common.edit' | t }}</button>
                @if (u.status === 'active' || u.status === 'invited') { <button matButton="outlined" class="danger" type="button" (click)="setStatus('suspended')">{{ 'users.suspend' | t }}</button> }
                @if (u.status === 'suspended') { <button matButton="outlined" type="button" (click)="setStatus('active')">{{ 'users.activate' | t }}</button> }
                @if (f.canDelete()) { <button matButton="outlined" class="danger" type="button" (click)="remove()">{{ 'common.delete' | t }}</button> }
              </div>
            }
          }
          @case ('permissions') {
            <p class="muted" style="margin-block-end: .6rem">{{ 'users.permHint' | t: { role: f.roleName(u.roleId) } }}</p>
            <div class="tbl">
              <table mat-table [dataSource]="modules" class="matrix">
                <ng-container matColumnDef="module">
                  <th mat-header-cell *matHeaderCellDef>{{ 'users.module' | t }}</th>
                  <td mat-cell *matCellDef="let m"><b>{{ 'nav.' + m | t }}</b></td>
                </ng-container>
                @for (a of actions; track a) {
                  <ng-container [matColumnDef]="a">
                    <th mat-header-cell *matHeaderCellDef>{{ 'users.action.' + a | t }}</th>
                    <td mat-cell *matCellDef="let m">
                      <span class="cell">
                        <i class="dot" [class.eff-on]="eff().has(key(m, a))" [class.eff-off]="!eff().has(key(m, a))" [matTooltip]="(eff().has(key(m, a)) ? 'users.effAllowed' : 'users.effDenied') | t"></i>
                        <mat-select class="ov" [value]="ov(m, a)" [disabled]="!f.canManageRoles()" (selectionChange)="setOv(key(m, a), $event.value)" [aria-label]="('nav.' + m | t) + ' ' + ('users.action.' + a | t)">
                          <mat-option value="inherit">{{ roleHas(key(m, a)) ? '✓' : '·' }} {{ 'users.ov.inherit' | t }}</mat-option>
                          <mat-option value="allow">{{ 'users.ov.allow' | t }}</mat-option>
                          <mat-option value="deny">{{ 'users.ov.deny' | t }}</mat-option>
                        </mat-select>
                      </span>
                    </td>
                  </ng-container>
                }
                <ng-container matColumnDef="eff">
                  <th mat-header-cell *matHeaderCellDef>{{ 'users.effective' | t }}</th>
                  <td mat-cell *matCellDef="let m"><b class="mono">{{ effCount(m) }}/{{ actions.length }}</b></td>
                </ng-container>
                <tr mat-header-row *matHeaderRowDef="matrixCols"></tr>
                <tr mat-row *matRowDef="let m; columns: matrixCols"></tr>
              </table>
            </div>
          }
          @case ('security') {
            <div class="secgrid">
              <div class="sec">
                <h3><mat-icon svgIcon="key" />{{ 'users.sec.password' | t }}</h3>
                <small class="muted">{{ 'users.sec.passwordHint' | t }}</small>
                @if (temp()) {
                  <app-alert kind="ok">
                    <small>{{ 'users.sec.tempOnce' | t }}</small>
                    <div class="pwbox"><code>{{ temp() }}</code><button matButton="outlined" type="button" (click)="copy()">{{ 'users.copy' | t }}</button></div>
                  </app-alert>
                }
                @if (f.canEdit()) {
                  <button matButton="outlined" type="button" (click)="resetPwd()">{{ 'users.sec.reset' | t }}</button>
                  <mat-slide-toggle [checked]="!!u.mustChangePassword" (change)="force($event.checked)">{{ 'users.sec.force' | t }}</mat-slide-toggle>
                }
              </div>
              <div class="sec">
                <h3><mat-icon svgIcon="shield" />{{ 'users.sec.mfa' | t }}</h3>
                <small class="muted">{{ (u.mfaEnabled ? 'users.mfa.on' : 'users.mfa.off') | t }}</small>
                @if (f.canEdit()) { <button matButton="outlined" type="button" (click)="toggleMfa()">{{ (u.mfaEnabled ? 'users.sec.mfaDisable' : 'users.sec.mfaEnable') | t }}</button> }
              </div>
              <div class="sec">
                <h3><mat-icon svgIcon="lock" />{{ 'users.sec.account' | t }}</h3>
                <small class="muted">{{ 'users.failedLogins' | t }}: {{ u.failedLogins }}</small>
                @if (u.status === 'locked') {
                  <app-alert kind="bad">{{ 'users.sec.lockedMsg' | t }}</app-alert>
                  @if (f.canEdit()) { <button matButton="outlined" type="button" (click)="unlock()">{{ 'users.sec.unlock' | t }}</button> }
                } @else { <small class="muted">{{ 'users.sec.notLocked' | t }}</small> }
              </div>
              <div class="sec">
                <h3><mat-icon svgIcon="logout" />{{ 'users.tab.sessions' | t }}</h3>
                <small class="muted">{{ 'users.sec.sessionsN' | t: { n: sessions().length } }}</small>
                @if (f.canEdit()) { <button matButton="outlined" class="danger" type="button" [disabled]="!revocable()" (click)="revokeAll()">{{ 'users.sec.revokeAll' | t }}</button> }
              </div>
            </div>
          }
          @case ('activity') {
            @if (!activity().length) { <p class="muted">{{ 'users.noActivity' | t }}</p> }
            @else {
              <ul class="tl">
                @for (e of activity(); track e.id) {
                  <li><span><b>{{ 'users.act.' + e.action | t }}</b> · {{ e.target }}</span>@if (e.details) { <small>{{ e.details }}</small> }<small>{{ f.dt(e.at) }}</small></li>
                }
              </ul>
            }
          }
          @case ('sessions') {
            @if (!sessions().length) { <p class="muted">{{ 'users.noSessions' | t }}</p> }
            @else {
              <div class="tbl"><table mat-table [dataSource]="sessions()">
                <ng-container matColumnDef="device">
                  <th mat-header-cell *matHeaderCellDef>{{ 'users.sess.device' | t }}</th>
                  <td mat-cell *matCellDef="let s">{{ s.device }} · {{ s.browser }}<br /><small class="muted">{{ s.location }}</small></td>
                </ng-container>
                <ng-container matColumnDef="ip">
                  <th mat-header-cell *matHeaderCellDef>{{ 'users.sess.ip' | t }}</th>
                  <td mat-cell *matCellDef="let s" dir="ltr" class="mono">{{ s.ip }}</td>
                </ng-container>
                <ng-container matColumnDef="started">
                  <th mat-header-cell *matHeaderCellDef>{{ 'users.sess.started' | t }}</th>
                  <td mat-cell *matCellDef="let s" class="mono">{{ f.dt(s.startedAt) }}</td>
                </ng-container>
                <ng-container matColumnDef="seen">
                  <th mat-header-cell *matHeaderCellDef>{{ 'users.sess.lastSeen' | t }}</th>
                  <td mat-cell *matCellDef="let s" class="mono">{{ f.dt(s.lastSeenAt) }}</td>
                </ng-container>
                <ng-container matColumnDef="act">
                  <th mat-header-cell *matHeaderCellDef></th>
                  <td mat-cell *matCellDef="let s">@if (s.id === f.auth.currentSessionId()) { <app-pill kind="ok">{{ 'users.sess.current' | t }}</app-pill> }
                    @else if (f.canEdit()) { <button matButton="outlined" class="danger" type="button" (click)="revoke(s.id)">{{ 'users.sess.revoke' | t }}</button> }</td>
                </ng-container>
                <tr mat-header-row *matHeaderRowDef="sessionCols"></tr>
                <tr mat-row *matRowDef="let s; columns: sessionCols"></tr>
              </table></div>
            }
          }
        }
                </div>
              </ng-template>
            </mat-tab>
          }
        </mat-tab-group>
        <button foot matButton="filled" type="button" (click)="closed.emit()">{{ 'common.close' | t }}</button>
      </app-modal>
    }`,
})
export class UserDetail {
  protected readonly f = inject(UsersFacade);
  protected readonly i18n = inject(I18n);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  readonly userId = input.required<string>();
  /** self-only mode: someone without users.view opening their own profile */
  readonly selfOnly = input(false);
  readonly closed = output<void>();
  readonly edit = output<string>();

  protected readonly modules = PERM_MODULES;
  protected readonly actions = PERM_ACTIONS;
  protected readonly matrixCols = ['module', ...PERM_ACTIONS, 'eff'];
  protected readonly sessionCols = ['device', 'ip', 'started', 'seen', 'act'];
  protected readonly initials = initialsOf;
  protected readonly tab = signal<DTab>('profile');
  protected readonly temp = signal('');
  protected readonly key = permKey;
  protected readonly user = computed(() => this.f.userById(this.userId()));
  protected readonly tabs = computed<DTab[]>(() => (this.selfOnly() ? ['profile', 'activity', 'sessions'] : ['profile', 'permissions', 'security', 'activity', 'sessions']));
  protected readonly eff = computed(() => effectivePermissions(this.user(), this.f.roleById(this.user()?.roleId)));
  protected readonly activity = computed(() => {
    const u = this.user(); if (!u) return [];
    return this.f.audit().filter((e) => e.actorId === u.id || e.target === u.name || e.target === u.email).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 50);
  });
  protected readonly sessions = computed(() => this.f.sessions().filter((s) => s.userId === this.userId()));
  protected readonly revocable = computed(() => this.sessions().some((s) => s.id !== this.f.auth.currentSessionId()));

  protected kind(s: UserStatus): PillKind { return STATUS_KIND[s]; }
  protected ov(m: string, a: string): OverrideState { const u = this.user(); return u ? overrideOf(u, permKey(m as never, a as never)) : 'inherit'; }
  protected roleHas(k: PermKey): boolean { return !!this.f.roleById(this.user()?.roleId)?.permissions.includes(k); }
  protected effCount(m: string): number { return this.actions.filter((a) => this.eff().has(permKey(m as never, a))).length; }

  protected async setOv(k: PermKey, v: OverrideState): Promise<void> { const u = this.user(); if (u) await this.f.setOverride(u, k, v); }
  private async refuse(r: string | null): Promise<boolean> { if (r) this.toast.show(this.i18n.t(r), 3600); return !!r; }
  protected async setStatus(s: 'active' | 'suspended'): Promise<void> {
    const u = this.user(); if (!u) return;
    if (s === 'suspended' && !(await this.confirm.ask(this.i18n.t('users.confirmSuspend', { name: u.name })))) return;
    if (!(await this.refuse(await this.f.setStatus(u, s)))) this.toast.show(this.i18n.t('common.saved'));
  }
  protected async remove(): Promise<void> {
    const u = this.user(); if (!u) return;
    if (!(await this.confirm.ask(this.i18n.t('users.confirmDelete', { name: u.name })))) return;
    if (!(await this.refuse(await this.f.removeUser(u)))) { this.toast.show(this.i18n.t('common.deleted')); this.closed.emit(); }
  }
  protected async resetPwd(): Promise<void> {
    const u = this.user(); if (!u) return;
    if (!(await this.confirm.ask(this.i18n.t('users.sec.confirmReset', { name: u.name })))) return;
    this.temp.set(await this.f.resetPassword(u));
  }
  protected async copy(): Promise<void> { this.toast.show(this.i18n.t((await copyText(this.temp())) ? 'users.copied' : 'users.copyFailed')); }
  protected async force(v: boolean): Promise<void> { const u = this.user(); if (u) await this.f.setForceChange(u, v); }
  protected async toggleMfa(): Promise<void> { const u = this.user(); if (u) await this.f.setMfa(u, !u.mfaEnabled); }
  protected async unlock(): Promise<void> { const u = this.user(); if (u) { await this.f.unlock(u); this.toast.show(this.i18n.t('users.sec.unlocked')); } }
  protected async revoke(id: string): Promise<void> { await this.f.revokeSession(id); this.toast.show(this.i18n.t('users.sess.revoked')); }
  protected async revokeAll(): Promise<void> {
    const u = this.user(); if (!u) return;
    if (!(await this.confirm.ask(this.i18n.t('users.sec.confirmRevokeAll', { name: u.name })))) return;
    await this.f.revokeUserSessions(u.id);
    this.toast.show(this.i18n.t('users.sess.revoked'));
  }
}
