import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { Modal, TPipe } from '../../../shared/ui';
import { CUSTOMER_TYPES, Customer, CustomerType } from '../../../domain/customers/customer';
import { newId, today } from '../../../domain/shared/dates';
import { CustomersFacade } from './customers.facade';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Component({
  selector: 'app-customer-form',
  imports: [Modal, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [heading]="(customer() ? 'customers.form.editTitle' : 'customers.form.newTitle') | t" (closed)="closed.emit()">
      <form class="stack" id="customer-form" (submit)="$event.preventDefault(); submit()">
        <div class="grid2">
          <label class="field span2">{{ 'common.name' | t }}
            <input type="text" [value]="name()" (input)="name.set(val($event))" />
          </label>
          <label class="field">{{ 'common.type' | t }}
            <select [value]="type()" (change)="type.set($any(val($event)))">
              @for (t of types; track t) { <option [value]="t" [selected]="t === type()">{{ 'ctype.' + t | t }}</option> }
            </select>
          </label>
          <label class="field">{{ 'common.status' | t }}
            <select [value]="status()" (change)="status.set($any(val($event)))">
              <option value="active" [selected]="status() === 'active'">{{ 'common.active' | t }}</option>
              <option value="inactive" [selected]="status() === 'inactive'">{{ 'common.inactive' | t }}</option>
            </select>
          </label>
          <label class="field">{{ 'common.phone' | t }}
            <input type="tel" dir="ltr" [value]="phone()" (input)="phone.set(val($event))" />
          </label>
          <label class="field">{{ 'common.email' | t }}
            <input type="email" dir="ltr" [value]="email()" (input)="email.set(val($event))" />
          </label>
          <label class="field span2">{{ 'common.city' | t }}
            <input type="text" [value]="city()" (input)="city.set(val($event))" />
          </label>
          <label class="field span2">{{ 'common.notes' | t }}
            <textarea rows="3" [value]="notes()" (input)="notes.set(val($event))"></textarea>
          </label>
        </div>
        @if (errors().length) {
          <p class="alert bad" role="alert">@for (e of errors(); track e) { <span style="display:block">{{ 'customers.err.' + e | t }}</span> }</p>
        }
      </form>
      <ng-container foot>
        <button class="btn" type="button" (click)="closed.emit()">{{ 'common.cancel' | t }}</button>
        <button class="btn primary" type="submit" form="customer-form">{{ 'common.save' | t }}</button>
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

  ngOnInit(): void {
    const c = this.customer();
    if (!c) return;
    this.name.set(c.name); this.type.set(c.type); this.status.set(c.status); this.phone.set(c.phone);
    this.email.set(c.email ?? ''); this.city.set(c.city ?? ''); this.notes.set(c.notes ?? '');
  }
  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }

  protected async submit(): Promise<void> {
    const err: string[] = [];
    if (!this.name().trim()) err.push('name');
    if (!this.phone().trim()) err.push('phone');
    if (this.email().trim() && !EMAIL.test(this.email().trim())) err.push('email');
    this.errors.set(err);
    if (err.length) return;
    const old = this.customer();
    await this.facade.save({
      id: old?.id ?? newId('c'), createdAt: old?.createdAt ?? today(),
      name: this.name().trim(), type: this.type(), status: this.status(), phone: this.phone().trim(),
      email: this.email().trim() || undefined, city: this.city().trim() || undefined, notes: this.notes().trim() || undefined,
    });
    this.toast.show(this.i18n.t(old ? 'customers.updated' : 'customers.created'));
    this.closed.emit();
  }
}
