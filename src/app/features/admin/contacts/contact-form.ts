import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { Contact } from '../../../domain/contacts/contact';
import { newId, today } from '../../../domain/shared/dates';
import { I18n } from '../../../core/i18n/i18n.service';
import { Modal, TPipe } from '../../../shared/ui';

@Component({
  selector: 'app-contact-form',
  imports: [Modal, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [heading]="(contact() ? 'contacts.edit' : 'contacts.new') | t" (closed)="cancel.emit()">
      <form class="grid2" (submit)="$event.preventDefault(); submit()" id="contact-form">
        <label class="field">{{ 'common.name' | t }}
          <input [value]="name()" (input)="name.set($any($event.target).value)" required /></label>
        <label class="field">{{ 'common.phone' | t }}
          <input type="tel" dir="ltr" [value]="phone()" (input)="phone.set($any($event.target).value)" placeholder="+965 9XXX XXXX" required /></label>
        <label class="field">{{ 'contacts.role' | t }}
          <input [value]="role()" (input)="role.set($any($event.target).value)" /></label>
        <label class="field">{{ 'contacts.company' | t }}
          <input [value]="company()" (input)="company.set($any($event.target).value)" /></label>
        <label class="field span2">{{ 'common.notes' | t }}
          <textarea rows="3" [value]="notes()" (input)="notes.set($any($event.target).value)"></textarea></label>
        @if (error()) { <p class="alert bad span2" role="alert">{{ error() }}</p> }
      </form>
      <ng-container foot>
        <button class="btn ghost" type="button" (click)="cancel.emit()">{{ 'common.cancel' | t }}</button>
        <button class="btn primary" type="submit" form="contact-form">{{ 'common.save' | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class ContactForm {
  private readonly i18n = inject(I18n);
  readonly contact = input<Contact | null>(null);
  readonly saved = output<Contact>();
  readonly cancel = output<void>();

  protected readonly name = signal('');
  protected readonly phone = signal('');
  protected readonly role = signal('');
  protected readonly company = signal('');
  protected readonly notes = signal('');
  protected readonly submitted = signal(false);
  protected readonly error = computed(() => {
    if (!this.submitted()) return '';
    if (!this.name().trim()) return this.i18n.t('common.required') + ': ' + this.i18n.t('common.name');
    if (this.phone().replace(/\D/g, '').length < 7) return this.i18n.t('contacts.phoneInvalid');
    return '';
  });

  ngOnInit(): void {
    const c = this.contact();
    if (c) { this.name.set(c.name); this.phone.set(c.phone); this.role.set(c.role ?? ''); this.company.set(c.company ?? ''); this.notes.set(c.notes ?? ''); }
  }
  protected submit(): void {
    this.submitted.set(true);
    if (this.error()) return;
    const c = this.contact();
    this.saved.emit({
      id: c?.id ?? newId('t'), createdAt: c?.createdAt ?? today(),
      name: this.name().trim(), phone: this.phone().trim(),
      role: this.role().trim() || undefined, company: this.company().trim() || undefined, notes: this.notes().trim() || undefined,
    });
  }
}
