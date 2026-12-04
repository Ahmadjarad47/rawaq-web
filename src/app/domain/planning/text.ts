/** Bilingual literal used by assistant answers (UI picks one with i18n.pick). */
export interface Bi { ar: string; en: string; }

/** Lower-cases, strips Arabic diacritics/tatweel, unifies alef/yaa/taa-marbuta and converts Arabic-Indic digits. */
export const normalize = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[؟?!.,;:،؛"'()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** true when `kw` occurs in `text` as a whole word / phrase (both already normalized). */
export const hasWord = (text: string, kw: string): boolean => ` ${text} `.includes(` ${kw} `);
