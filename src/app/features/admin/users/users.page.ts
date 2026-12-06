import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { MATERIAL_UI, PageHead, TPipe } from '../../../shared/ui';
import { AuditTab } from './audit-tab';
import { RolesTab } from './roles-tab';
import { SessionsTab } from './sessions-tab';
import { TempPasswordDialog } from './temp-password-dialog';
import { UserDetail } from './user-detail';
import { UserForm } from './user-form';
import { UsersFacade } from './users.facade';
import { UsersTab } from './users-tab';

type PageTab = 'users' | 'roles' | 'audit' | 'sessions';

@Component({
  selector: 'app-users-page',
  imports: [PageHead, TPipe, ...MATERIAL_UI, UsersTab, RolesTab, AuditTab, SessionsTab, UserForm, UserDetail, TempPasswordDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './users.shared.scss',
  template: `
    <div class="stack">
      <app-page-head [title]="'nav.users' | t" [sub]="'users.sub' | t" />
      @if (!selfOnly()) {
        <mat-tab-group [selectedIndex]="tabIndex()" (selectedIndexChange)="tab.set(tabs[$event].id)" animationDuration="0ms" [mat-stretch-tabs]="false" [attr.aria-label]="'nav.users' | t">
          @for (t of tabs; track t.id) {
            <mat-tab>
              <ng-template mat-tab-label><mat-icon [svgIcon]="t.icon" /> {{ 'users.tab.' + t.id | t }}<b class="tab-n">{{ counts()[t.id] }}</b></ng-template>
              <ng-template matTabContent>
                <div class="tab-body">
                  @switch (t.id) {
                    @case ('users') { <app-users-tab (open)="detailId.set($event)" (edit)="editUser($event, false)" (create)="formUser.set(null)" /> }
                    @case ('roles') { <app-roles-tab /> }
                    @case ('audit') { <app-audit-tab /> }
                    @case ('sessions') { <app-sessions-tab /> }
                  }
                </div>
              </ng-template>
            </mat-tab>
          }
        </mat-tab-group>
      }
    </div>

    @if (formUser() !== undefined) {
      <app-user-form [user]="formUserObj()" (done)="formDone($event)" (cancel)="formCancel()" />
    }
    @if (detailId(); as id) {
      <app-user-detail [userId]="id" [selfOnly]="selfOnly()" (closed)="closeDetail()" (edit)="editUser($event, true)" />
    }
    @if (f.issued(); as p) { <app-temp-password-dialog [issued]="p" (closed)="f.issued.set(null)" /> }`,
})
export default class Page {
  protected readonly f = inject(UsersFacade);
  private readonly router = inject(Router);
  /** ?open=<userId> (profile link from the header user menu) */
  readonly open = input<string>();

  protected readonly tabs: { id: PageTab; icon: string }[] = [
    { id: 'users', icon: 'users' }, { id: 'roles', icon: 'shield' }, { id: 'audit', icon: 'history' }, { id: 'sessions', icon: 'lock' },
  ];
  protected readonly tab = signal<PageTab>('users');
  protected readonly tabIndex = computed(() => this.tabs.findIndex((t) => t.id === this.tab()));
  protected readonly detailId = signal<string | null>(null);
  /** undefined = form closed, null = new user, string = editing that user id */
  protected readonly formUser = signal<string | null | undefined>(undefined);
  private returnToDetail = false;
  protected readonly formUserObj = computed(() => { const id = this.formUser(); return id ? this.f.userById(id) ?? null : null; });
  /** no users.view: the page only serves the own-profile drawer */
  protected readonly selfOnly = computed(() => !this.f.auth.can('users.view'));
  protected readonly counts = computed(() => ({ users: this.f.users().length, roles: this.f.roles().length, audit: this.f.audit().length, sessions: this.f.sessions().length }));

  constructor() {
    void this.f.load();
    effect(() => { const id = this.open(); if (id && this.f.userById(id)) this.detailId.set(id); });
  }

  protected editUser(id: string, fromDetail: boolean): void {
    this.returnToDetail = fromDetail;
    if (fromDetail) this.detailId.set(null);
    this.formUser.set(id);
  }
  protected formDone(id: string): void {
    this.formUser.set(undefined);
    this.detailId.set(this.returnToDetail ? id : null);
    this.returnToDetail = false;
  }
  protected formCancel(): void {
    if (this.returnToDetail && this.formUser()) this.detailId.set(this.formUser() as string);
    this.formUser.set(undefined); this.returnToDetail = false;
  }
  protected closeDetail(): void {
    this.detailId.set(null);
    if (this.open()) void this.router.navigate([], { queryParams: { open: null }, queryParamsHandling: 'merge', replaceUrl: true });
    if (this.selfOnly()) void this.router.navigateByUrl('/admin');
  }
}
