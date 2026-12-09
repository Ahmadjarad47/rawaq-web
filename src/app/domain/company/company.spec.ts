import { describe, expect, it } from 'vitest';
import { COMPANY_LIMITS, CompanyInfo, DEFAULT_COMPANY, normalizeCompany, validateCompany } from './company';

const ok: CompanyInfo = { nameAr: 'رواق للأبواب', nameEn: 'Rawaq Doors', addressAr: 'الري، قطعة 1', addressEn: 'Rai, block 1', crNo: '412563', noteAr: 'شكراً', noteEn: 'Thanks' };

describe('company details validation (rule R10)', () => {
  it('accepts valid details and the shipped defaults', () => {
    expect(validateCompany(ok)).toEqual([]);
    expect(validateCompany({ ...DEFAULT_COMPANY })).toEqual([]);
  });
  it('the name is required in both languages: 2..120 characters after trimming', () => {
    expect(validateCompany({ ...ok, nameAr: '' })).toEqual(['name']);
    expect(validateCompany({ ...ok, nameEn: '   ' })).toEqual(['name']);
    expect(validateCompany({ ...ok, nameAr: 'ر' })).toEqual(['name']);
    expect(validateCompany({ ...ok, nameAr: 'ر'.repeat(COMPANY_LIMITS.nameMin) })).toEqual([]);
    expect(validateCompany({ ...ok, nameEn: 'x'.repeat(COMPANY_LIMITS.nameMax) })).toEqual([]);
    expect(validateCompany({ ...ok, nameEn: 'x'.repeat(COMPANY_LIMITS.nameMax + 1) })).toEqual(['name']);
  });
  it('address <= 300, CR number <= 40, note <= 500; the empty optional fields are fine', () => {
    expect(validateCompany({ ...ok, addressAr: '', addressEn: '', crNo: '', noteAr: '', noteEn: '' })).toEqual([]);
    expect(validateCompany({ ...ok, addressEn: 'a'.repeat(301) })).toEqual(['address']);
    expect(validateCompany({ ...ok, addressAr: 'a'.repeat(300) })).toEqual([]);
    expect(validateCompany({ ...ok, crNo: '1'.repeat(41) })).toEqual(['crNo']);
    expect(validateCompany({ ...ok, noteAr: 'n'.repeat(501) })).toEqual(['note']);
    expect(validateCompany({ ...ok, noteEn: 'n'.repeat(500) })).toEqual([]);
  });
  it('reports every failed rule, in a stable order', () => {
    expect(validateCompany({ nameAr: '', nameEn: '', addressAr: 'a'.repeat(301), addressEn: '', crNo: '1'.repeat(41), noteAr: 'n'.repeat(501), noteEn: '' })).toEqual(['name', 'address', 'crNo', 'note']);
  });
  it('trimming is part of the rule: padding does not count toward the limit', () => {
    const padded = normalizeCompany({ ...ok, nameEn: '  Rawaq  ', crNo: ' 412563 ' });
    expect(padded.nameEn).toBe('Rawaq');
    expect(padded.crNo).toBe('412563');
    expect(validateCompany({ ...ok, addressAr: ' ' + 'a'.repeat(300) + ' ' })).toEqual([]);
  });
});
