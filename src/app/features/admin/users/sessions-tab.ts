import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { Confirm, Empty, Pill, TPipe } from '../../../shared/ui';
import { UsersFacade } from './users.facade';

@Component({
  selector: 'app-sessions-tab',
  imports: [Empty, Pill, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './users.shared.scss',
  template: `
    <div class="stack">
      <div class="toolbar">
        <select [value]="userId()" (change)="userId.set($any($event.target).value)" [attr.aria-label]="'users.col.user' | t">
          <option value="">{{ 'users.sess.allUsers' | t }}</option>
          @for (u of owners(); track u.id) { <option [value]="u.id">{{ i18n.pick(u.name, u.nameEn) }}</option> }
        </select>
        <span class="muted">{{ 'users.sess.count' | t: { n: list().length } }}</span>
        <span class="grow"></span>
        @if (userId() && f.canEdit()) { <button class="btn danger" type="button" (click)="revokeUser()">{{ 'users.sec.revokeAll' | t }}</button> }
      </div>
      @if (!list().length) {
        <div class="page"><app-empty icon="users" [title]="'users.sess.emptyTitle' | t" [text]="'users.sess.emptyText' | t" /></div>
      } @else {
        <div class="page flush"><div class="tbl"><table>
          <thead><tr><th>{{ 'users.col.user' | t }}</th><th>{{ 'users.sess.device' | t }}</th><th>{{ 'users.sess.ip' | t }}</th><th>{{ 'users.sess.location' | t }}</th>
            <th>{{ 'users.sess.started' | t }}</th><th>{{ 'users.sess.lastSeen' | t }}</th><th></th></tr></thead>
          <tbody>
            @for (s of list(); track s.id) {
              <tr>
                <td>{{ f.userName(s.userId) }}</td><td>{{ s.device }} · {{ s.browser }}</td><td dir="ltr" class="mono">{{ s.ip }}</td><td>{{ s.location }}</td>
                <td class="mono">{{ f.dt(s.startedAt) }}</td><td class="mono">{{ f.dt(s.lastSeenAt) }}</td>
                <td>@if (s.id === f.auth.currentSessionId()) { <app-pill kind="ok">{{ 'users.sess.current' | t }}</app-pill> }
                  @else if (f.canEdit()) { <button class="btn sm danger" type="button" (click)="revoke(s.id)">{{ 'users.sess.revoke' | t }}</button> }</td>
              </tr>
            }
          </tbody>
        </table></div></div>
      }
    </div>`,
})
export class SessionsTab {
  protected readonly f = inject(UsersFacade);
  protected readonly i18n = inject(I18n);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  protected readonly userId = signal('');
  protected readonly owners = computed(() => this.f.users().filter((u) => this.f.sessions().some((s) => s.userId === u.id)));
  protected readonly list = computed(() => this.f.sessions().filter((s) => !this.userId() || s.userId === this.userId()).sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt)));

  protected async revoke(id: string): Promise<void> { await this.f.revokeSession(id); this.toast.show(this.i18n.t('users.sess.revoked')); }
  protected async revokeUser(): Promise<void> {
    const id = this.userId(); if (!id) return;
    if (!(await this.confirm.ask(this.i18n.t('users.sec.confirmRevokeAll', { name: this.f.userName(id) })))) return;
    await this.f.revokeUserSessions(id);
    this.toast.show(this.i18n.t('users.sess.revoked'));
  }
}
