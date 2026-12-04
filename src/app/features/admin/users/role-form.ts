import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { newId } from '../../../domain/shared/dates';
import { ALL_PERMS, PERM_ACTIONS, PERM_MODULES, PermAction, PermKey, PermModule, Role, permKey } from '../../../domain/users/user';
import { Modal, TPipe } from '../../../shared/ui';
import { UsersFacade } from './users.facade';

@Component({
  selector: 'app-role-form',
  imports: [Modal, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './users.shared.scss',
  template: `
    <app-modal [heading]="(isNew() ? 'users.role.new' : 'users.role.edit') | t" [wide]="true" (closed)="cancel.emit()">
      <form class="stack-sm" (submit)="$event.preventDefault(); submit()" id="role-form" novalidate>
        <div class="grid2">
          <label class="field">{{ 'users.nameAr' | t }} *<input [value]="name()" (input)="name.set($any($event.target).value)" required /></label>
          <label class="field">{{ 'users.nameEn' | t }} *<input dir="ltr" [value]="nameEn()" (input)="nameEn.set($any($event.target).value)" required /></label>
          <label class="field span2">{{ 'users.role.desc' | t }}<input [value]="description()" (input)="description.set($any($event.target).value)" /></label>
          <label class="field">{{ 'users.role.color' | t }}<input type="color" [value]="color()" (input)="color.set($any($event.target).value)" /></label>
        </div>
        <h3>{{ 'users.role.matrix' | t }} <small class="muted">({{ perms().size }}/{{ total }})</small></h3>
        @if (locked()) { <p class="alert">{{ 'users.role.ownerLocked' | t }}</p> }
        <div class="tbl">
          <table class="matrix">
            <thead><tr>
              <th>{{ 'users.module' | t }}</th>
              @for (a of actions; track a) {
                <th><label class="cell"><input type="checkbox" [disabled]="locked()" [checked]="colAll(a)" (change)="setCol(a, $any($event.target).checked)" [attr.aria-label]="'users.selectColumn' | t: { name: ('users.action.' + a | t) }" />{{ 'users.action.' + a | t }}</label></th>
              }
              <th>{{ 'users.all' | t }}</th>
            </tr></thead>
            <tbody>
              @for (m of modules; track m) {
                <tr>
                  <td><b>{{ 'nav.' + m | t }}</b></td>
                  @for (a of actions; track a) {
                    <td><input type="checkbox" [disabled]="locked()" [checked]="perms().has(key(m, a))" (change)="set(key(m, a), $any($event.target).checked)" [attr.aria-label]="('nav.' + m | t) + ' ' + ('users.action.' + a | t)" /></td>
                  }
                  <td><input type="checkbox" [disabled]="locked()" [checked]="rowAll(m)" (change)="setRow(m, $any($event.target).checked)" [attr.aria-label]="'users.selectRow' | t: { name: ('nav.' + m | t) }" /></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        @if (error()) { <p class="alert bad" role="alert">{{ error() }}</p> }
      </form>
      <ng-container foot>
        <button class="btn ghost" type="button" (click)="cancel.emit()">{{ 'common.cancel' | t }}</button>
        <button class="btn primary" type="submit" form="role-form" [disabled]="!f.canManageRoles()">{{ 'common.save' | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class RoleForm implements OnInit {
  protected readonly f = inject(UsersFacade);
  private readonly i18n = inject(I18n);
  private readonly toast = inject(Toast);
  /** null = new role; `template` pre-fills a new role (duplicate) */
  readonly role = input<Role | null>(null);
  readonly done = output<void>();
  readonly cancel = output<void>();

  protected readonly modules = PERM_MODULES;
  protected readonly actions = PERM_ACTIONS;
  protected readonly total = ALL_PERMS.length;
  protected readonly key = permKey;
  protected readonly name = signal('');
  protected readonly nameEn = signal('');
  protected readonly description = signal('');
  protected readonly color = signal('#a67c3d');
  protected readonly perms = signal<Set<PermKey>>(new Set());
  protected readonly submitted = signal(false);
  protected readonly isNew = computed(() => !this.role());
  /** the Owner role always keeps every permission */
  protected readonly locked = computed(() => this.role()?.id === 'owner' || !this.f.canManageRoles());
  protected readonly error = computed(() => {
    if (!this.submitted()) return '';
    if (!this.name().trim() || !this.nameEn().trim()) return this.i18n.t('common.required') + ': ' + this.i18n.t('users.nameAr') + ' / ' + this.i18n.t('users.nameEn');
    return '';
  });

  ngOnInit(): void {
    const r = this.role();
    if (r) { this.name.set(r.name); this.nameEn.set(r.nameEn); this.description.set(r.description); this.color.set(r.color); this.perms.set(new Set(r.permissions)); }
  }
  protected set(k: PermKey, on: boolean): void { this.perms.update((s) => { const n = new Set(s); if (on) n.add(k); else n.delete(k); return n; }); }
  protected rowAll(m: PermModule): boolean { return this.actions.every((a) => this.perms().has(permKey(m, a))); }
  protected colAll(a: PermAction): boolean { return this.modules.every((m) => this.perms().has(permKey(m, a))); }
  protected setRow(m: PermModule, on: boolean): void { this.perms.update((s) => { const n = new Set(s); for (const a of this.actions) { if (on) n.add(permKey(m, a)); else n.delete(permKey(m, a)); } return n; }); }
  protected setCol(a: PermAction, on: boolean): void { this.perms.update((s) => { const n = new Set(s); for (const m of this.modules) { if (on) n.add(permKey(m, a)); else n.delete(permKey(m, a)); } return n; }); }

  protected async submit(): Promise<void> {
    this.submitted.set(true);
    if (this.error()) return;
    const r = this.role();
    const role: Role = {
      id: r?.id ?? newId('r-'), name: this.name().trim(), nameEn: this.nameEn().trim(), description: this.description().trim(), color: this.color(),
      system: r?.system ?? false, permissions: ALL_PERMS.filter((p) => this.perms().has(p)),
    };
    await this.f.saveRole(role, !r);
    this.toast.show(this.i18n.t('common.saved'));
    this.done.emit();
  }
}
