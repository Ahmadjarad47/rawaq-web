import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { Confirm, Empty, MATERIAL_UI, Pill, TPipe, tableSource } from '../../../shared/ui';
import { UsersFacade } from './users.facade';

@Component({
  selector: 'app-sessions-tab',
  imports: [Empty, Pill, TPipe, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './users.shared.scss',
  template: `
    <div class="stack">
      <div class="toolbar">
        <mat-form-field subscriptSizing="dynamic">
          <mat-select [value]="userId()" (selectionChange)="userId.set($event.value); pager()?.firstPage()" [aria-label]="'users.col.user' | t">
            <mat-option value="">{{ 'users.sess.allUsers' | t }}</mat-option>
            @for (u of owners(); track u.id) { <mat-option [value]="u.id">{{ i18n.pick(u.name, u.nameEn) }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <span class="muted">{{ 'users.sess.count' | t: { n: list().length } }}</span>
        <span class="grow"></span>
        @if (userId() && f.canEdit()) { <button matButton="outlined" class="danger" type="button" (click)="revokeUser()">{{ 'users.sec.revokeAll' | t }}</button> }
      </div>
      @if (!list().length) {
        <div class="page"><app-empty icon="users" [title]="'users.sess.emptyTitle' | t" [text]="'users.sess.emptyText' | t" /></div>
      } @else {
        <div class="page flush"><div class="tbl"><table mat-table [dataSource]="ds" matSort>
            <ng-container matColumnDef="user">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>{{ 'users.col.user' | t }}</th>
              <td mat-cell *matCellDef="let s" >{{ f.userName(s.userId) }}</td>
            </ng-container>
            <ng-container matColumnDef="device">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>{{ 'users.sess.device' | t }}</th>
              <td mat-cell *matCellDef="let s" >{{ s.device }} · {{ s.browser }}</td>
            </ng-container>
            <ng-container matColumnDef="ip">
              <th mat-header-cell *matHeaderCellDef>{{ 'users.sess.ip' | t }}</th>
              <td mat-cell *matCellDef="let s" dir="ltr" class="mono">{{ s.ip }}</td>
            </ng-container>
            <ng-container matColumnDef="location">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>{{ 'users.sess.location' | t }}</th>
              <td mat-cell *matCellDef="let s">{{ s.location }}</td>
            </ng-container>
            <ng-container matColumnDef="startedAt">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>{{ 'users.sess.started' | t }}</th>
              <td mat-cell *matCellDef="let s" class="mono">{{ f.dt(s.startedAt) }}</td>
            </ng-container>
            <ng-container matColumnDef="lastSeenAt">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>{{ 'users.sess.lastSeen' | t }}</th>
              <td mat-cell *matCellDef="let s" class="mono">{{ f.dt(s.lastSeenAt) }}</td>
            </ng-container>
            <ng-container matColumnDef="act">
              <th mat-header-cell *matHeaderCellDef></th>
              <td mat-cell *matCellDef="let s">@if (s.id === f.auth.currentSessionId()) { <app-pill kind="ok">{{ 'users.sess.current' | t }}</app-pill> }
                @else if (f.canEdit()) { <button matButton="outlined" class="danger" type="button" (click)="revoke(s.id)">{{ 'users.sess.revoke' | t }}</button> }</td>
            </ng-container>
            <tr mat-header-row *matHeaderRowDef="cols"></tr>
            <tr mat-row *matRowDef="let s; columns: cols"></tr>
        </table></div>
        <mat-paginator [pageSize]="10" [pageSizeOptions]="[10, 25, 50]" showFirstLastButtons /></div>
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
  protected readonly cols = ['user', 'device', 'ip', 'location', 'startedAt', 'lastSeenAt', 'act'];
  protected readonly sort = viewChild(MatSort);
  protected readonly pager = viewChild(MatPaginator);
  protected readonly list = computed(() => this.f.sessions().filter((s) => !this.userId() || s.userId === this.userId()).sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt)));
  protected readonly ds = tableSource(this.list, { sort: this.sort, paginator: this.pager, accessors: { user: (s) => this.f.userName(s.userId), device: (s) => s.device + ' ' + s.browser } });

  private async refuse(r: string | null): Promise<boolean> { if (r) this.toast.show(this.i18n.t(r), 3600); return !!r; }
  protected async revoke(id: string): Promise<void> { if (!(await this.refuse(await this.f.revokeSession(id)))) this.toast.show(this.i18n.t('users.sess.revoked')); }
  protected async revokeUser(): Promise<void> {
    const id = this.userId(); if (!id) return;
    if (!(await this.confirm.ask(this.i18n.t('users.sec.confirmRevokeAll', { name: this.f.userName(id) })))) return;
    if (!(await this.refuse(await this.f.revokeUserSessions(id)))) this.toast.show(this.i18n.t('users.sess.revoked'));
  }
}
