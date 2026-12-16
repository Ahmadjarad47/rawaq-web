import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { Alert, MATERIAL_UI, Modal, TPipe } from '../../../shared/ui';
import { CUSTOMER_TYPES, Customer, CustomerType } from '../../../domain/customers/customer';
import { newId, today } from '../../../domain/shared/dates';
import { DATA_MODE } from '../../../data/data.config';
import { CRM_ERR_MESSAGES, crmErrorText } from '../../../data/http/crm.errors';
import { CustomersFacade } from './customers.facade';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Component({
  selector: 'app-customer-form',
  imports: [Alert, Modal, TPipe, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [heading]="(customer() ? 'customers.form.editTitle' : 'customers.form.newTitle') | t" (closed)="closed.emit()">
      <form class="stack" id="customer-form" (submit)="$event.preventDefault(); submit()">
        <div class="grid2">
          <mat-form-field class="span2">
            <mat-label>{{ 'common.name' | t }}</mat-label>
            <input matInput type="text" [value]="name()" (input)="name.set(val($event))" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>{{ 'common.type' | t }}</mat-label>
            <mat-select [value]="type()" (selectionChange)="type.set($event.value)">
              @for (t of types; track t) { <mat-option [value]="t">{{ 'ctype.' + t | t }}</mat-option> }
            </mat-select>
          </mat-form-field>
          <mat-form-field>
            <mat-label>{{ 'common.status' | t }}</mat-label>
            <mat-select [value]="status()" (selectionChange)="status.set($event.value)">
              <mat-option value="active">{{ 'common.active' | t }}</mat-option>
              <mat-option value="inactive">{{ 'common.inactive' | t }}</mat-option>
            </mat-select>
          </mat-form-field>
          <mat-form-field>
            <mat-label>{{ 'common.phone' | t }}</mat-label>
            <input matInput type="tel" dir="ltr" [value]="phone()" (input)="phone.set(val($event))" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>{{ 'common.email' | t }}</mat-label>
            <input matInput type="email" dir="ltr" [value]="email()" (input)="email.set(val($event))" />
          </mat-form-field>
          <mat-form-field class="span2">
            <mat-label>{{ 'common.city' | t }}</mat-label>
            <input matInput type="text" [value]="city()" (input)="city.set(val($event))" />
          </mat-form-field>
          <mat-form-field class="span2">
            <mat-label>{{ 'common.notes' | t }}</mat-label>
            <textarea matInput cdkTextareaAutosize cdkAutosizeMinRows="3" [value]="notes()" (input)="notes.set(val($event))"></textarea>
          </mat-form-field>
        </div>
        @if (errors().length) {
          <app-alert kind="bad">@for (e of errors(); track e) { <span style="display:block">{{ 'customers.err.' + e | t }}</span> }</app-alert>
        }
        @if (serverError()) { <app-alert kind="bad">{{ serverError() }}</app-alert> }
      </form>
      <ng-container foot>
        <button matButton="outlined" type="button" (click)="closed.emit()">{{ 'common.cancel' | t }}</button>
        <button matButton="filled" type="submit" form="customer-form">{{ 'common.save' | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class CustomerForm implements OnInit {
  readonly customer = input<Customer>();
  readonly closed = output<void>();
  private readonly facade = inject(CustomersFacade);
  private readonly toast = inject(Toast);
  private readonly i18n = inject(I18n);

  protected readonly types = CUSTOMER_TYPES;
  protected readonly name = signal('');
  protected readonly type = signal<CustomerType>('contractor');
  protected readonly status = signal<'active' | 'inactive'>('active');
  protected readonly phone = signal('');
  protected readonly email = signal('');
  protected readonly city = signal('');
  protected readonly notes = signal('');
  protected readonly errors = signal<string[]>([]);
  /** the API's rejection (422 type, 400 per field, 412 stale ...) in the user's language */
  protected readonly serverError = signal('');

  ngOnInit(): void {
    this.i18n.add(CRM_ERR_MESSAGES);
    const c = this.customer();
    if (!c) return;
    this.name.set(c.name); this.type.set(c.type); this.status.set(c.status); this.phone.set(c.phone);
    this.email.set(c.email ?? ''); this.city.set(c.city ?? ''); this.notes.set(c.notes ?? '');
  }
  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }

  protected async submit(): Promise<void> {
    const err: string[] = [];
    if (!this.name().trim()) err.push('name');
    if (!this.phone().trim() || (DATA_MODE === 'http' && this.phone().replace(/\D/g, '').length < 7)) err.push('phone');
    if (this.email().trim() && !EMAIL.test(this.email().trim())) err.push('email');
    this.errors.set(err); this.serverError.set('');
    if (err.length) return;
    const old = this.customer();
    try {
      await this.facade.save({
        id: old?.id ?? newId('c'), createdAt: old?.createdAt ?? today(), stats: old?.stats,
        name: this.name().trim(), type: this.type(), status: this.status(), phone: this.phone().trim(),
        email: this.email().trim() || undefined, city: this.city().trim() || undefined, notes: this.notes().trim() || undefined,
      });
    } catch (e) { this.serverError.set(crmErrorText(e, this.i18n)); return; }
    this.toast.show(this.i18n.t(old ? 'customers.updated' : 'customers.created'));
    this.closed.emit();
  }
}
