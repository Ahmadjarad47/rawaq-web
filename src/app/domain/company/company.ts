/**
 * Company details printed on the invoice / receipt / Excel header (part 13, `masterdata.settings` company section).
 * Pure TS, no Angular. The limits are the spec's rule R10; the server validates the same rules (`Settings.CompanyInvalid`, `failedRules`).
 */
export interface CompanyInfo {
  nameAr: string;
  nameEn: string;
  addressAr: string;
  addressEn: string;
  /** commercial registration number */
  crNo: string;
  /** terms line printed under the documents */
  noteAr: string;
  noteEn: string;
}

export const DEFAULT_COMPANY: Readonly<CompanyInfo> = {
  nameAr: 'رواق للأبواب', nameEn: 'Rawaq', addressAr: 'الكويت', addressEn: 'Kuwait', crNo: '', noteAr: '', noteEn: '',
};

export const COMPANY_LIMITS = { nameMin: 2, nameMax: 120, address: 300, crNo: 40, note: 500 } as const;

/** the rule names a failed save reports (`failedRules` on the server): the i18n keys are `setup.company.err.<rule>` */
export type CompanyRule = 'name' | 'address' | 'crNo' | 'note';

export const validateCompany = (c: CompanyInfo): CompanyRule[] => {
  const L = COMPANY_LIMITS;
  const out: CompanyRule[] = [];
  const nameOk = (s: string): boolean => { const n = s.trim().length; return n >= L.nameMin && n <= L.nameMax; };
  if (!nameOk(c.nameAr) || !nameOk(c.nameEn)) out.push('name');
  if (c.addressAr.trim().length > L.address || c.addressEn.trim().length > L.address) out.push('address');
  if (c.crNo.trim().length > L.crNo) out.push('crNo');
  if (c.noteAr.trim().length > L.note || c.noteEn.trim().length > L.note) out.push('note');
  return out;
};

/** every field trimmed (what is sent and stored) */
export const normalizeCompany = (c: CompanyInfo): CompanyInfo => ({
  nameAr: c.nameAr.trim(), nameEn: c.nameEn.trim(), addressAr: c.addressAr.trim(), addressEn: c.addressEn.trim(),
  crNo: c.crNo.trim(), noteAr: c.noteAr.trim(), noteEn: c.noteEn.trim(),
});
