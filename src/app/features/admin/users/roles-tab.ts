import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { Role } from '../../../domain/users/user';
import { Icon, Modal, Pill, TPipe } from '../../../shared/ui';
import { RoleForm } from './role-form';
import { UsersFacade } from './users.facade';

@Component({
  selector: 'app-roles-tab',
  imports: [Icon, Pill, Modal, TPipe, RoleForm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './users.shared.scss',
  template: `
    <div class="stack">
      @if (f.canManageRoles()) {
        <div class="toolbar"><span class="grow"></span>
          <button class="btn primary" type="button" (click)="openNew()"><app-icon name="plus" [size]="18" /> {{ 'users.role.new' | t }}</button></div>
      }
      <div class="cards">
        @for (r of f.roles(); track r.id) {
          <article class="rcard" [style.--rc]="r.color">
            <div class="row"><h3 class="grow">{{ i18n.pick(r.name, r.nameEn) }}</h3>@if (r.system) { <app-pill kind="info">{{ 'users.role.system' | t }}</app-pill> }</div>
            <p>{{ r.description }}</p>
            <div class="meta"><span><app-icon name="users" [size]="15" /> {{ 'users.role.members' | t: { n: f.memberCount(r.id) } }}</span>
              <span><app-icon name="key" [size]="15" /> {{ 'users.role.perms' | t: { n: r.permissions.length } }}</span></div>
            <div class="row btns">
              @if (f.canManageRoles()) {
                <button class="btn sm" type="button" (click)="edit(r)">{{ 'common.edit' | t }}</button>
                <button class="btn sm ghost" type="button" (click)="duplicate(r)">{{ 'users.role.duplicate' | t }}</button>
                @if (!r.system) { <button class="btn sm ghost danger" type="button" (click)="askDelete(r)">{{ 'common.delete' | t }}</button> }
              } @else { <button class="btn sm ghost" type="button" (click)="edit(r)">{{ 'users.role.view' | t }}</button> }
            </div>
          </article>
        }
      </div>
    </div>

    @if (formOpen()) { <app-role-form [role]="editing()" (done)="formOpen.set(false)" (cancel)="formOpen.set(false)" /> }

    @if (deleting(); as d) {
      <app-modal [heading]="'users.role.delete' | t" (closed)="deleting.set(null)">
        <div class="stack-sm">
          <p>{{ 'users.role.confirmDelete' | t: { name: i18n.pick(d.name, d.nameEn) } }}</p>
          @if (members()) {
            <p class="alert">{{ 'users.role.reassignHint' | t: { n: members() } }}</p>
            <label class="field">{{ 'users.role.reassignTo' | t }}
              <select [value]="target()" (change)="target.set($any($event.target).value)">
                <option value="">—</option>
                @for (r of otherRoles(); track r.id) { <option [value]="r.id">{{ i18n.pick(r.name, r.nameEn) }}</option> }
              </select></label>
          }
        </div>
        <ng-container foot>
          <button class="btn ghost" type="button" (click)="deleting.set(null)">{{ 'common.cancel' | t }}</button>
          <button class="btn danger" type="button" [disabled]="members() > 0 && !target()" (click)="doDelete(d)">{{ 'common.delete' | t }}</button>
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
    const copy = await this.f.duplicateRole(r);
    this.toast.show(this.i18n.t('users.role.duplicated'));
    this.edit(copy);
  }
  protected askDelete(r: Role): void { this.target.set(''); this.deleting.set(r); }
  protected async doDelete(r: Role): Promise<void> {
    const refusal = await this.f.deleteRole(r, this.target() || undefined);
    if (refusal) { this.toast.show(this.i18n.t(refusal), 3600); return; }
    this.deleting.set(null);
    this.toast.show(this.i18n.t('common.deleted'));
  }
}
