import { Injectable, inject } from '@angular/core';
import { CONTACTS } from '../../../data/ports/tokens';
import { EntityStore } from '../../../data/entity-store';
import { Contact } from '../../../domain/contacts/contact';

@Injectable({ providedIn: 'root' })
export class ContactsFacade extends EntityStore<Contact> { constructor() { super(inject(CONTACTS)); } }
