import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { DATA_MODE } from '../../../data/data.config';
import { CrmApi } from '../../../data/http/crm.api';
import { CRM_ERR_MESSAGES, crmErrorText } from '../../../data/http/crm.errors';
import { Contact } from '../../../domain/contacts/contact';
import { DocumentsUnavailableError, documentErrorText } from '../../../data/http/document.service';
import { Confirm, Empty, ExportFormat, ExportMenu, MATERIAL_UI, PageHead, TPipe } from '../../../shared/ui';
import { ContactForm } from './contact-form';
import { ContactsFacade } from './contacts.facade';
import { MESSAGES } from './contacts.i18n';
import { contactsCsv, initials, telHref, waHref } from './contacts.util';
import { permChecker } from '../../../core/auth/can';
import { CONTACTS } from '../../../data/ports/tokens';
import { entityById, onQueryParam } from '../shared/deep-link';

@Component({
  selector: 'app-contacts-page',
  imports: [...MATERIAL_UI, PageHead, Empty, ExportMenu, TPipe, ContactForm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './contacts.page.html',
  styleUrl: './contacts.page.scss',
})
export default class Page {
  protected readonly can = permChecker();
  private readonly facade = inject(ContactsFacade);
  private readonly confirm = inject(Confirm);
  private readonly toast = inject(Toast);
  protected readonly i18n = inject(I18n);
  private readonly crm = DATA_MODE === 'http' ? inject(CrmApi) : null;

  protected readonly q = signal('');
  protected readonly editing = signal<Contact | null>(null);
  protected readonly formOpen = signal(false);
  /** the API's rejection of the last save/delete (shown in the form / as a toast) */
  protected readonly saveError = signal('');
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

  constructor() {
    inject(I18n).add(MESSAGES); inject(I18n).add(CRM_ERR_MESSAGES); void this.facade.load();
    // part 14: `?open={id}` (the command palette) shows that contact: its form for an editor, else the list filtered to its name
    const repo = inject(CONTACTS);
    onQueryParam('open', async (id) => {
      await this.facade.load();
      const c = await entityById(this.facade, repo, id);
      if (!c) return;
      if (this.can('contacts.edit')) this.openEdit(c); else this.q.set(c.name);
    });
  }

  protected openNew(): void { this.editing.set(null); this.saveError.set(''); this.formOpen.set(true); }
  protected openEdit(c: Contact): void { this.editing.set(c); this.saveError.set(''); this.formOpen.set(true); }
  protected async onSaved(c: Contact): Promise<void> {
    try { await this.facade.save(c); } catch (e) { this.saveError.set(crmErrorText(e, this.i18n)); return; }
    this.formOpen.set(false);
    this.toast.show(this.i18n.t('common.saved'));
  }
  protected async remove(c: Contact): Promise<void> {
    if (!(await this.confirm.ask(this.i18n.t('contacts.confirmDelete', { name: c.name })))) return;
    try { await this.facade.remove(c.id); } catch (e) { this.toast.show(crmErrorText(e, this.i18n)); return; }
    this.toast.show(this.i18n.t('common.deleted'));
  }
  /** the export menu: the server's styled Excel (the demo has none) or the CSV */
  protected async exportAs(format: ExportFormat): Promise<void> {
    if (format === 'csv') { await this.exportCsv(); return; }
    try {
      if (!this.crm) throw new DocumentsUnavailableError();
      await this.crm.contactsXlsx(this.q().trim() || undefined);
      this.toast.show(this.i18n.t('contacts.exported'));
    } catch (e) { this.toast.show(documentErrorText(e, this.i18n), 4000); }
  }
  private async exportCsv(): Promise<void> {
    const header = ['common.name', 'common.phone', 'contacts.role', 'contacts.company', 'common.notes'].map((k) => this.i18n.t(k));
    let csv: string;
    try { csv = this.crm ? await this.crm.contactsCsv(this.q().trim() || undefined) : contactsCsv(this.list(), header); } catch (e) { this.toast.show(crmErrorText(e, this.i18n)); return; }
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'contacts.csv'; a.click();
    URL.revokeObjectURL(url);
    this.toast.show(this.i18n.t('contacts.exported'));
  }
}
