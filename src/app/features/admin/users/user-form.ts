import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { newId, today } from '../../../domain/shared/dates';
import { User, departmentsOf, isEmailTaken, isValidEmail } from '../../../domain/users/user';
import { Alert, MATERIAL_UI, Modal, TPipe } from '../../../shared/ui';
import { UsersFacade } from './users.facade';

const COLORS = ['#1C1C1A', '#3e7eb6', '#2f8a62', '#7a5ea8', '#d69a2d', '#c8493d', '#5b7f8a', '#8a5a44'];

@Component({
  selector: 'app-user-form',
  imports: [Modal, TPipe, Alert, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './users.shared.scss',
  template: `
    <app-modal [heading]="(user() ? 'users.editUser' : 'users.invite') | t" [wide]="true" (closed)="cancel.emit()">
      <form class="grid2" (submit)="$event.preventDefault(); submit()" id="user-form" novalidate>
        <mat-form-field><mat-label>{{ 'users.nameAr' | t }}</mat-label>
          <input matInput [value]="name()" (input)="name.set(val($event))" required /></mat-form-field>
        <mat-form-field><mat-label>{{ 'users.nameEn' | t }}</mat-label>
          <input matInput dir="ltr" [value]="nameEn()" (input)="nameEn.set(val($event))" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'users.email' | t }}</mat-label>
          <input matInput type="email" dir="ltr" [value]="email()" (input)="email.set(val($event))" required /></mat-form-field>
        <mat-form-field><mat-label>{{ 'common.phone' | t }}</mat-label>
          <input matInput type="tel" dir="ltr" [value]="phone()" (input)="phone.set(val($event))" placeholder="+965 9XXX XXXX" required /></mat-form-field>
        <mat-form-field><mat-label>{{ 'users.col.dept' | t }}</mat-label>
          <input matInput [matAutocomplete]="deptAuto" [value]="department()" (input)="department.set(val($event))" />
          <mat-autocomplete #deptAuto="matAutocomplete" (optionSelected)="department.set($event.option.value)">
            @for (d of deptOptions(); track d) { <mat-option [value]="d">{{ d }}</mat-option> }
          </mat-autocomplete></mat-form-field>
        <mat-form-field><mat-label>{{ 'users.jobTitle' | t }}</mat-label>
          <input matInput [value]="jobTitle()" (input)="jobTitle.set(val($event))" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'users.col.role' | t }}</mat-label>
          <mat-select [value]="roleId()" (selectionChange)="roleId.set($event.value)" required>
            @for (r of f.roles(); track r.id) { <mat-option [value]="r.id">{{ i18n.pick(r.name, r.nameEn) }}</mat-option> }
          </mat-select></mat-form-field>
        @if (!user()) {
          <div class="chk-line stack-sm"><mat-slide-toggle [checked]="sendInvite()" (change)="sendInvite.set($event.checked)">{{ 'users.sendInvite' | t }}</mat-slide-toggle>
            <small class="muted">{{ 'users.sendInviteHint' | t }}</small></div>
        }
        <mat-form-field class="span2"><mat-label>{{ 'common.notes' | t }}</mat-label>
          <textarea matInput cdkTextareaAutosize cdkAutosizeMinRows="2" [value]="notes()" (input)="notes.set(val($event))"></textarea></mat-form-field>
        @if (error()) { <app-alert kind="bad" class="span2">{{ error() }}</app-alert> }
      </form>
      <ng-container foot>
        <button matButton="text" type="button" (click)="cancel.emit()">{{ 'common.cancel' | t }}</button>
        <button matButton="filled" type="submit" form="user-form" [disabled]="busy()">{{ (user() ? 'common.save' : 'users.createUser') | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class UserForm implements OnInit {
  protected readonly f = inject(UsersFacade);
  protected readonly i18n = inject(I18n);
  private readonly toast = inject(Toast);
  readonly user = input<User | null>(null);
  readonly done = output<string>();
  readonly cancel = output<void>();

  protected readonly name = signal('');
  protected readonly nameEn = signal('');
  protected readonly email = signal('');
  protected readonly phone = signal('');
  protected readonly department = signal('');
  protected readonly jobTitle = signal('');
  protected readonly roleId = signal('viewer');
  protected readonly notes = signal('');
  protected readonly sendInvite = signal(true);
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  protected readonly serverError = signal('');
  protected readonly depts = computed(() => departmentsOf(this.f.users()));
  protected readonly deptOptions = computed(() => { const q = this.department().trim().toLowerCase(); return this.depts().filter((d) => d.toLowerCase().includes(q)); });
  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected readonly error = computed(() => {
    if (this.serverError()) return this.serverError();
    if (!this.submitted()) return '';
    if (!this.name().trim()) return this.i18n.t('common.required') + ': ' + this.i18n.t('users.nameAr');
    if (!isValidEmail(this.email())) return this.i18n.t('users.err.email');
    if (isEmailTaken(this.f.users(), this.email(), this.user()?.id)) return this.i18n.t('users.err.emailTaken');
    if (this.phone().replace(/\D/g, '').length < 7) return this.i18n.t('users.err.phone');
    if (!this.f.roleById(this.roleId())) return this.i18n.t('common.required') + ': ' + this.i18n.t('users.col.role');
    return '';
  });

  ngOnInit(): void {
    const u = this.user();
    if (u) {
      this.name.set(u.name); this.nameEn.set(u.nameEn ?? ''); this.email.set(u.email); this.phone.set(u.phone); this.department.set(u.department);
      this.jobTitle.set(u.jobTitle); this.roleId.set(u.roleId); this.notes.set(u.notes ?? '');
    } else {
      /* the API ids roles by UUID: pick the default (viewer) by code, falling back to the first role */
      const def = this.f.roles().find((r) => (r.code ?? r.id) === 'viewer') ?? this.f.roles()[0];
      if (def) this.roleId.set(def.id);
    }
  }

  protected async submit(): Promise<void> {
    this.serverError.set('');
    this.submitted.set(true);
    if (this.error()) return;
    this.busy.set(true);
    const u = this.user();
    const base = {
      name: this.name().trim(), nameEn: this.nameEn().trim() || undefined, email: this.email().trim(), phone: this.phone().trim(),
      department: this.department().trim(), jobTitle: this.jobTitle().trim(), roleId: this.roleId(), notes: this.notes().trim() || undefined,
    };
    if (u) {
      const r = await this.f.updateUser({ ...u, ...base });
      this.busy.set(false);
      if (r) { this.serverError.set(this.i18n.t(r)); return; }
      this.toast.show(this.i18n.t('common.saved')); this.done.emit(u.id);
    } else {
      const nu: User = {
        ...base, id: newId('u-'), avatarColor: COLORS[this.f.users().length % COLORS.length], status: this.sendInvite() ? 'invited' : 'active',
        createdAt: today(), mfaEnabled: false, failedLogins: 0, permissionOverrides: {}, mustChangePassword: true,
      };
      const res = await this.f.createUser(nu);
      this.busy.set(false);
      if (res.refusal) { this.serverError.set(this.i18n.t(res.refusal)); return; }
      this.toast.show(this.i18n.t(this.sendInvite() ? 'users.inviteSent' : 'common.saved')); this.done.emit(res.id);
    }
  }
}
