import { Contact } from '../../../domain/contacts/contact';

/** digits only, as required by wa.me links */
export const waDigits = (phone: string): string => phone.replace(/\D/g, '');
export const telHref = (phone: string): string => 'tel:' + phone.replace(/[^\d+]/g, '');
export const waHref = (phone: string): string => 'https://wa.me/' + waDigits(phone);
export const initials = (name: string): string => name.replace(/^(م\.|أبو|Eng\.?|Mr\.?|Mrs\.?)\s*/i, '').trim().charAt(0) || name.charAt(0);

const esc = (v: string | undefined): string => `"${(v ?? '').replaceAll('"', '""')}"`;
export const contactsCsv = (list: Contact[], header: string[]): string =>
  '﻿' + [header.map(esc).join(','), ...list.map((c) => [c.name, c.phone, c.role, c.company, c.notes].map(esc).join(','))].join('\r\n');
