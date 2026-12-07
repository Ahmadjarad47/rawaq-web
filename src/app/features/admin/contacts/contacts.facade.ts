import { Injectable, inject } from '@angular/core';
import { CONTACTS } from '../../../data/ports/tokens';
import { DATA_MODE } from '../../../data/data.config';
import { EntityStore } from '../../../data/entity-store';
import { isStaleError } from '../../../data/http/crm.errors';
import { Contact } from '../../../domain/contacts/contact';

@Injectable({ providedIn: 'root' })
export class ContactsFacade extends EntityStore<Contact> {
  constructor() { super(inject(CONTACTS)); }

  /** http: the server's answer replaces the draft; a 412 reloads the list (fresh versions) */
  override async save(c: Contact): Promise<Contact> {
    if (DATA_MODE !== 'http') return super.save(c);
    try { return await super.save(c); } catch (e) {
      if (isStaleError(e)) await this.refresh().catch(() => undefined);
      throw e;
    }
  }
  override async remove(id: string): Promise<void> {
    if (DATA_MODE !== 'http') return super.remove(id);
    try { await super.remove(id); } catch (e) {
      if (isStaleError(e)) await this.refresh().catch(() => undefined);
      throw e;
    }
  }
}
