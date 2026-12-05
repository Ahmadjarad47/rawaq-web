import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { Contact } from '../../../domain/contacts/contact';
import { Confirm, Empty, MATERIAL_UI, PageHead, TPipe } from '../../../shared/ui';
import { ContactForm } from './contact-form';
import { ContactsFacade } from './contacts.facade';
import { MESSAGES } from './contacts.i18n';
import { contactsCsv, initials, telHref, waHref } from './contacts.util';

@Component({
  selector: 'app-contacts-page',
  imports: [...MATERIAL_UI, PageHead, Empty, TPipe, ContactForm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './contacts.page.html',
  styleUrl: './contacts.page.scss',
})
export default class Page {
  private readonly facade = inject(ContactsFacade);
  private readonly confirm = inject(Confirm);
  private readonly toast = inject(Toast);
  protected readonly i18n = inject(I18n);

  protected readonly q = signal('');
  protected readonly editing = signal<Contact | null>(null);
  protected readonly formOpen = signal(false);
  protected readonly all = this.facade.items;
  protected readonly list = computed(() => {
    const q = this.q().trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    const l = this.all();
    return (q ? l.filter((c) => [c.name, c.company, c.role].some((s) => s?.toLowerCase().includes(q)) || (digits && c.phone.replace(/\D/g, '').includes(digits))) : l)
      .slice().sort((a, b) => a.name.localeCompare(b.name, this.i18n.lang()));
  });
  protected readonly initials = initials;
  protected readonly telHref = telHref;
  protected readonly waHref = waHref;

  constructor() { inject(I18n).add(MESSAGES); void this.facade.load(); }

  protected openNew(): void { this.editing.set(null); this.formOpen.set(true); }
  protected openEdit(c: Contact): void { this.editing.set(c); this.formOpen.set(true); }
  protected async onSaved(c: Contact): Promise<void> {
    await this.facade.save(c);
    this.formOpen.set(false);
    this.toast.show(this.i18n.t('common.saved'));
  }
  protected async remove(c: Contact): Promise<void> {
    if (!(await this.confirm.ask(this.i18n.t('contacts.confirmDelete', { name: c.name })))) return;
    await this.facade.remove(c.id);
    this.toast.show(this.i18n.t('common.deleted'));
  }
  protected exportCsv(): void {
    const header = ['common.name', 'common.phone', 'contacts.role', 'contacts.company', 'common.notes'].map((k) => this.i18n.t(k));
    const blob = new Blob([contactsCsv(this.list(), header)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'contacts.csv'; a.click();
    URL.revokeObjectURL(url);
    this.toast.show(this.i18n.t('contacts.exported'));
  }
}
