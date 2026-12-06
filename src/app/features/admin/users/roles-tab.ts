import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { Role } from '../../../domain/users/user';
import { Alert, MATERIAL_UI, Modal, Pill, TPipe } from '../../../shared/ui';
import { RoleForm } from './role-form';
import { UsersFacade } from './users.facade';

@Component({
  selector: 'app-roles-tab',
  imports: [Pill, Modal, TPipe, Alert, RoleForm, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './users.shared.scss',
  template: `
    <div class="stack">
      @if (f.canManageRoles()) {
        <div class="toolbar"><span class="grow"></span>
          <button matButton="filled" type="button" (click)="openNew()"><mat-icon svgIcon="plus" /> {{ 'users.role.new' | t }}</button></div>
      }
      <div class="cards">
        @for (r of f.roles(); track r.id) {
          <mat-card appearance="outlined" class="rcard" [style.--rc]="r.color">
            <div class="row"><h3 class="grow">{{ i18n.pick(r.name, r.nameEn) }}</h3>@if (r.system) { <app-pill kind="info">{{ 'users.role.system' | t }}</app-pill> }</div>
            <p>{{ r.description }}</p>
            <div class="meta"><span><mat-icon svgIcon="users" /> {{ 'users.role.members' | t: { n: f.memberCount(r.id) } }}</span>
              <span><mat-icon svgIcon="key" /> {{ 'users.role.perms' | t: { n: r.permissions.length } }}</span></div>
            <div class="row btns">
              @if (f.canManageRoles()) {
                <button matButton="outlined" type="button" (click)="edit(r)">{{ 'common.edit' | t }}</button>
                <span class="grow"></span>
                <button matIconButton type="button" [matMenuTriggerFor]="rm" [attr.aria-label]="'common.actions' | t" [matTooltip]="'common.actions' | t"><mat-icon svgIcon="menu" /></button>
                <mat-menu #rm="matMenu">
                  <button mat-menu-item type="button" (click)="duplicate(r)">{{ 'users.role.duplicate' | t }}</button>
                  @if (!r.system) { <button mat-menu-item type="button" class="danger" (click)="askDelete(r)">{{ 'common.delete' | t }}</button> }
                </mat-menu>
              } @else { <button matButton="text" type="button" (click)="edit(r)">{{ 'users.role.view' | t }}</button> }
            </div>
          </mat-card>
        }
      </div>
    </div>

    @if (formOpen()) { <app-role-form [role]="editing()" (done)="formOpen.set(false)" (cancel)="formOpen.set(false)" /> }

    @if (deleting(); as d) {
      <app-modal [heading]="'users.role.delete' | t" (closed)="deleting.set(null)">
        <div class="stack-sm">
          <p>{{ 'users.role.confirmDelete' | t: { name: i18n.pick(d.name, d.nameEn) } }}</p>
          @if (members()) {
            <app-alert kind="warn">{{ 'users.role.reassignHint' | t: { n: members() } }}</app-alert>
            <mat-form-field>
              <mat-label>{{ 'users.role.reassignTo' | t }}</mat-label>
              <mat-select [value]="target()" (selectionChange)="target.set($event.value)">
                <mat-option value="">—</mat-option>
                @for (r of otherRoles(); track r.id) { <mat-option [value]="r.id">{{ i18n.pick(r.name, r.nameEn) }}</mat-option> }
              </mat-select>
            </mat-form-field>
          }
        </div>
        <ng-container foot>
          <button matButton="text" type="button" (click)="deleting.set(null)">{{ 'common.cancel' | t }}</button>
          <button matButton="outlined" class="danger" type="button" [disabled]="members() > 0 && !target()" (click)="doDelete(d)">{{ 'common.delete' | t }}</button>
        </ng-container>
      </app-modal>
    }`,
})
export class RolesTab {
  protected readonly f = inject(UsersFacade);
  protected readonly i18n = inject(I18n);
  private readonly toast = inject(Toast);
  protected readonly formOpen = signal(false);
  protected readonly editing = signal<Role | null>(null);
  protected readonly deleting = signal<Role | null>(null);
  protected readonly target = signal('');
  protected readonly members = computed(() => { const d = this.deleting(); return d ? this.f.memberCount(d.id) : 0; });
  protected readonly otherRoles = computed(() => this.f.roles().filter((r) => r.id !== this.deleting()?.id));

  protected openNew(): void { this.editing.set(null); this.formOpen.set(true); }
  protected edit(r: Role): void { this.editing.set(r); this.formOpen.set(true); }
  protected async duplicate(r: Role): Promise<void> {
    const res = await this.f.duplicateRole(r);
    if (res.refusal || !res.role) { this.toast.show(this.i18n.t(res.refusal ?? 'idn.err.generic'), 3600); return; }
    this.toast.show(this.i18n.t('users.role.duplicated'));
    this.edit(res.role);
  }
  protected askDelete(r: Role): void { this.target.set(''); this.deleting.set(r); }
  protected async doDelete(r: Role): Promise<void> {
    const refusal = await this.f.deleteRole(r, this.target() || undefined);
    if (refusal) { this.toast.show(this.i18n.t(refusal), 3600); return; }
    this.deleting.set(null);
    this.toast.show(this.i18n.t('common.deleted'));
  }
}
