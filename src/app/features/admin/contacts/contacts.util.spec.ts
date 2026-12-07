import { describe, expect, it } from 'vitest';
import { Contact } from '../../../domain/contacts/contact';
import { contactsCsv } from './contacts.util';

describe('contactsCsv', () => {
  it('escapes quotes and neutralises formula cells', () => {
    const c = { id: 'c1', name: '=cmd|calc', phone: '@x', role: 'a"b', company: '', notes: '-1+1' } as unknown as Contact;
    const out = contactsCsv([c], ['h']);
    expect(out).toContain(`"'=cmd|calc"`);
    expect(out).toContain(`"'@x"`);
    expect(out).toContain('"a""b"');
    expect(out).toContain(`"'-1+1"`);
  });
});
