import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { auditCsv, filterAudit } from '../../../domain/users/user';
import { Empty, Icon, Pill, PillKind, TPipe } from '../../../shared/ui';
import { UsersFacade } from './users.facade';
import { downloadCsv } from './users.util';

const PAGE = 15;

@Component({
  selector: 'app-audit-tab',
  imports: [Empty, Icon, Pill, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './users.shared.scss',
  template: `
    <div class="stack">
      <div class="toolbar">
        <input type="search" [value]="q()" (input)="q.set($any($event.target).value); page.set(1)" [placeholder]="'users.audit.searchPh' | t" [attr.aria-label]="'common.search' | t" />
        <select [value]="actor()" (change)="actor.set($any($event.target).value); page.set(1)" [attr.aria-label]="'users.audit.actor' | t">
          <option value="">{{ 'users.audit.allActors' | t }}</option>
          @for (u of actors(); track u.id) { <option [value]="u.id">{{ u.name }}</option> }
        </select>
        <select [value]="action()" (change)="action.set($any($event.target).value); page.set(1)" [attr.aria-label]="'users.audit.action' | t">
          <option value="">{{ 'users.audit.allActions' | t }}</option>
          @for (a of actions(); track a) { <option [value]="a">{{ 'users.act.' + a | t }}</option> }
        </select>
        <label class="row"><small class="muted">{{ 'users.audit.from' | t }}</small><input type="date" [value]="from()" (input)="from.set($any($event.target).value); page.set(1)" /></label>
        <label class="row"><small class="muted">{{ 'users.audit.to' | t }}</small><input type="date" [value]="to()" (input)="to.set($any($event.target).value); page.set(1)" /></label>
        <span class="grow"></span>
        @if (f.canExport()) { <button class="btn" type="button" (click)="exportCsv()" [disabled]="!list().length"><app-icon name="download" [size]="16" /> {{ 'users.exportCsv' | t }}</button> }
      </div>
      @if (!list().length) {
        <div class="page"><app-empty icon="history" [title]="'users.audit.emptyTitle' | t" [text]="'users.audit.emptyText' | t" /></div>
      } @else {
        <div class="page flush">
          <div class="tbl"><table>
            <thead><tr><th>{{ 'common.date' | t }}</th><th>{{ 'users.audit.actor' | t }}</th><th>{{ 'users.audit.action' | t }}</th><th>{{ 'users.audit.target' | t }}</th><th>{{ 'users.audit.details' | t }}</th></tr></thead>
            <tbody>
              @for (e of pageItems(); track e.id) {
                <tr>
                  <td class="mono">{{ f.dt(e.at) }}</td>
                  <td>{{ f.userName(e.actorId) === e.actorId ? ('users.audit.anonymous' | t) : f.userName(e.actorId) }}</td>
                  <td><app-pill [kind]="kind(e.action)">{{ 'users.act.' + e.action | t }}</app-pill></td>
                  <td>{{ e.target }}</td>
                  <td class="wrap">{{ e.details }}</td>
                </tr>
              }
            </tbody>
          </table></div>
          <div class="pager">
            <span class="muted">{{ 'users.audit.count' | t: { n: list().length } }}</span>
            <span class="row">
              <button class="btn sm" type="button" [disabled]="cur() <= 1" (click)="page.set(cur() - 1)">{{ 'users.prev' | t }}</button>
              <span class="mono">{{ cur() }} / {{ pages() }}</span>
              <button class="btn sm" type="button" [disabled]="cur() >= pages()" (click)="page.set(cur() + 1)">{{ 'users.next' | t }}</button>
            </span>
          </div>
        </div>
      }
    </div>`,
})
export class AuditTab {
  protected readonly f = inject(UsersFacade);
  private readonly i18n = inject(I18n);
  private readonly toast = inject(Toast);
  protected readonly q = signal('');
  protected readonly actor = signal('');
  protected readonly action = signal('');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly page = signal(1);
  protected readonly actors = computed(() => this.f.users().filter((u) => this.f.audit().some((e) => e.actorId === u.id)));
  protected readonly actions = computed(() => [...new Set(this.f.audit().map((e) => e.action))].sort());
  protected readonly list = computed(() => filterAudit(this.f.audit(), { q: this.q(), actorId: this.actor(), action: this.action(), from: this.from(), to: this.to() }));
  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.list().length / PAGE)));
  protected readonly cur = computed(() => Math.min(this.page(), this.pages()));
  protected readonly pageItems = computed(() => this.list().slice((this.cur() - 1) * PAGE, this.cur() * PAGE));

  protected kind(a: string): PillKind { return a.includes('failed') || a.includes('delete') || a.includes('suspend') || a.includes('revoke') ? 'bad' : a.startsWith('login') || a === 'logout' ? 'neutral' : a.includes('create') || a.includes('invite') ? 'ok' : 'info'; }
  protected exportCsv(): void {
    const header = ['common.date', 'users.audit.actor', 'users.audit.action', 'users.audit.target', 'users.audit.details'].map((k) => this.i18n.t(k));
    const rows = this.list().map((e) => ({ ...e, action: this.i18n.t('users.act.' + e.action) }));
    downloadCsv(auditCsv(rows, this.f.users().map((u) => ({ ...u, name: this.i18n.pick(u.name, u.nameEn) })), header), 'audit-log.csv');
    this.toast.show(this.i18n.t('users.exported'));
  }
}
