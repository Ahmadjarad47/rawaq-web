import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { newId, today } from '../../../domain/shared/dates';
import { User, departmentsOf, isEmailTaken, isValidEmail } from '../../../domain/users/user';
import { Modal, TPipe } from '../../../shared/ui';
import { UsersFacade } from './users.facade';

const COLORS = ['#a67c3d', '#3e7eb6', '#2f8a62', '#7a5ea8', '#d69a2d', '#c8493d', '#5b7f8a', '#8a5a44'];

@Component({
  selector: 'app-user-form',
  imports: [Modal, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './users.shared.scss',
  template: `
    <app-modal [heading]="(user() ? 'users.editUser' : 'users.invite') | t" [wide]="true" (closed)="cancel.emit()">
      <form class="grid2" (submit)="$event.preventDefault(); submit()" id="user-form" novalidate>
        <label class="field">{{ 'users.nameAr' | t }} *
          <input [value]="name()" (input)="name.set($any($event.target).value)" required /></label>
        <label class="field">{{ 'users.nameEn' | t }}
          <input dir="ltr" [value]="nameEn()" (input)="nameEn.set($any($event.target).value)" /></label>
        <label class="field">{{ 'users.email' | t }} *
          <input type="email" dir="ltr" [value]="email()" (input)="email.set($any($event.target).value)" required /></label>
        <label class="field">{{ 'common.phone' | t }} *
          <input type="tel" dir="ltr" [value]="phone()" (input)="phone.set($any($event.target).value)" placeholder="+965 9XXX XXXX" required /></label>
        <label class="field">{{ 'users.col.dept' | t }}
          <input list="dept-list" [value]="department()" (input)="department.set($any($event.target).value)" />
          <datalist id="dept-list">@for (d of depts(); track d) { <option [value]="d"></option> }</datalist></label>
        <label class="field">{{ 'users.jobTitle' | t }}
          <input [value]="jobTitle()" (input)="jobTitle.set($any($event.target).value)" /></label>
        <label class="field">{{ 'users.col.role' | t }} *
          <select [value]="roleId()" (change)="roleId.set($any($event.target).value)">
            @for (r of f.roles(); track r.id) { <option [value]="r.id" [selected]="r.id === roleId()">{{ i18n.pick(r.name, r.nameEn) }}</option> }
          </select></label>
        @if (!user()) {
          <label class="field chk-line"><span><input type="checkbox" [checked]="sendInvite()" (change)="sendInvite.set($any($event.target).checked)" /> {{ 'users.sendInvite' | t }}</span>
            <small class="muted">{{ 'users.sendInviteHint' | t }}</small></label>
        }
        <label class="field span2">{{ 'common.notes' | t }}
          <textarea rows="2" [value]="notes()" (input)="notes.set($any($event.target).value)"></textarea></label>
        @if (error()) { <p class="alert bad span2" role="alert">{{ error() }}</p> }
      </form>
      <ng-container foot>
        <button class="btn ghost" type="button" (click)="cancel.emit()">{{ 'common.cancel' | t }}</button>
        <button class="btn primary" type="submit" form="user-form" [disabled]="busy()">{{ (user() ? 'common.save' : 'users.createUser') | t }}</button>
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
    } else if (!this.f.roleById('viewer')) this.roleId.set(this.f.roles()[0]?.id ?? '');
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
      await this.f.createUser(nu);
      this.busy.set(false);
      this.toast.show(this.i18n.t(this.sendInvite() ? 'users.inviteSent' : 'common.saved')); this.done.emit(nu.id);
    }
  }
}
