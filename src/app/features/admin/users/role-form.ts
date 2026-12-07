import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { newId } from '../../../domain/shared/dates';
import { ALL_PERMS, isOwnerRole, PERM_ACTIONS, PERM_MODULES, PermAction, PermKey, PermModule, Role, permKey } from '../../../domain/users/user';
import { Alert, MATERIAL_UI, Modal, TPipe } from '../../../shared/ui';
import { UsersFacade } from './users.facade';

@Component({
  selector: 'app-role-form',
  imports: [Modal, TPipe, Alert, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './users.shared.scss',
  template: `
    <app-modal [heading]="(isNew() ? 'users.role.new' : 'users.role.edit') | t" [wide]="true" (closed)="cancel.emit()">
      <form class="stack-sm" (submit)="$event.preventDefault(); submit()" id="role-form" novalidate>
        <div class="grid2">
          <mat-form-field><mat-label>{{ 'users.nameAr' | t }}</mat-label><input matInput [value]="name()" (input)="name.set(val($event))" required /></mat-form-field>
          <mat-form-field><mat-label>{{ 'users.nameEn' | t }}</mat-label><input matInput dir="ltr" [value]="nameEn()" (input)="nameEn.set(val($event))" required /></mat-form-field>
          <mat-form-field class="span2"><mat-label>{{ 'users.role.desc' | t }}</mat-label><input matInput [value]="description()" (input)="description.set(val($event))" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'users.role.color' | t }}</mat-label><input matInput type="color" [value]="color()" (input)="color.set(val($event))" /></mat-form-field>
        </div>
        <h3>{{ 'users.role.matrix' | t }} <small class="muted">({{ perms().size }}/{{ total }})</small></h3>
        @if (locked()) { <app-alert kind="info">{{ 'users.role.ownerLocked' | t }}</app-alert> }
        <div class="tbl">
          <table mat-table [dataSource]="modules" class="matrix">
            <ng-container matColumnDef="module">
              <th mat-header-cell *matHeaderCellDef>{{ 'users.module' | t }}</th>
              <td mat-cell *matCellDef="let m"><b>{{ 'nav.' + m | t }}</b></td>
            </ng-container>
            @for (a of actions; track a) {
              <ng-container [matColumnDef]="a">
                <th mat-header-cell *matHeaderCellDef><mat-checkbox [disabled]="locked()" [checked]="colAll(a)" (change)="setCol(a, $event.checked)" [aria-label]="'users.selectColumn' | t: { name: ('users.action.' + a | t) }">{{ 'users.action.' + a | t }}</mat-checkbox></th>
                <td mat-cell *matCellDef="let m"><mat-checkbox [disabled]="locked()" [checked]="perms().has(key(m, a))" (change)="set(key(m, a), $event.checked)" [aria-label]="('nav.' + m | t) + ' ' + ('users.action.' + a | t)" /></td>
              </ng-container>
            }
            <ng-container matColumnDef="all">
              <th mat-header-cell *matHeaderCellDef>{{ 'users.all' | t }}</th>
              <td mat-cell *matCellDef="let m"><mat-checkbox [disabled]="locked()" [checked]="rowAll(m)" (change)="setRow(m, $event.checked)" [aria-label]="'users.selectRow' | t: { name: ('nav.' + m | t) }" /></td>
            </ng-container>
            <tr mat-header-row *matHeaderRowDef="cols"></tr>
            <tr mat-row *matRowDef="let m; columns: cols"></tr>
          </table>
        </div>
        @if (error()) { <app-alert kind="bad">{{ error() }}</app-alert> }
      </form>
      <ng-container foot>
        <button matButton="text" type="button" (click)="cancel.emit()">{{ 'common.cancel' | t }}</button>
        <button matButton="filled" type="submit" form="role-form" [disabled]="!f.canManageRoles()">{{ 'common.save' | t }}</button>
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
  protected readonly cols = ['module', ...PERM_ACTIONS, 'all'];
  protected readonly total = ALL_PERMS.length;
  protected readonly key = permKey;
  protected readonly name = signal('');
  protected readonly nameEn = signal('');
  protected readonly description = signal('');
  protected readonly color = signal('#1C1C1A');
  protected readonly perms = signal<Set<PermKey>>(new Set());
  protected readonly submitted = signal(false);
  protected readonly serverError = signal('');
  protected readonly isNew = computed(() => !this.role());
  /** the Owner role always keeps every permission */
  protected readonly locked = computed(() => isOwnerRole(this.role() ?? undefined) || !this.f.canManageRoles());
  protected readonly error = computed(() => {
    if (this.serverError()) return this.serverError();
    if (!this.submitted()) return '';
    if (!this.name().trim() || !this.nameEn().trim()) return this.i18n.t('common.required') + ': ' + this.i18n.t('users.nameAr') + ' / ' + this.i18n.t('users.nameEn');
    return '';
  });

  ngOnInit(): void {
    const r = this.role();
    if (r) { this.name.set(r.name); this.nameEn.set(r.nameEn); this.description.set(r.description); this.color.set(r.color); this.perms.set(new Set(r.permissions)); }
  }
  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected set(k: PermKey, on: boolean): void { this.perms.update((s) => { const n = new Set(s); if (on) n.add(k); else n.delete(k); return n; }); }
  protected rowAll(m: PermModule): boolean { return this.actions.every((a) => this.perms().has(permKey(m, a))); }
  protected colAll(a: PermAction): boolean { return this.modules.every((m) => this.perms().has(permKey(m, a))); }
  protected setRow(m: PermModule, on: boolean): void { this.perms.update((s) => { const n = new Set(s); for (const a of this.actions) { if (on) n.add(permKey(m, a)); else n.delete(permKey(m, a)); } return n; }); }
  protected setCol(a: PermAction, on: boolean): void { this.perms.update((s) => { const n = new Set(s); for (const m of this.modules) { if (on) n.add(permKey(m, a)); else n.delete(permKey(m, a)); } return n; }); }

  protected async submit(): Promise<void> {
    this.serverError.set('');
    this.submitted.set(true);
    if (this.error()) return;
    const r = this.role();
    const role: Role = {
      id: r?.id ?? newId('r-'), name: this.name().trim(), nameEn: this.nameEn().trim(), description: this.description().trim(), color: this.color(),
      system: r?.system ?? false, permissions: ALL_PERMS.filter((p) => this.perms().has(p)),
    };
    const refusal = await this.f.saveRole(role, !r);
    if (refusal) { this.serverError.set(this.i18n.t(refusal)); return; }
    this.toast.show(this.i18n.t('common.saved'));
    this.done.emit();
  }
}
