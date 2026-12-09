/** cells a spreadsheet would evaluate as a formula (CSV injection): leading = + - @ tab CR */
const FORMULA_LEAD = /^[=+\-@\t\r]/;
/** a plain negative number ("-12.500") is data, not a formula */
const PLAIN_NEGATIVE = /^-\d+(?:\.\d+)?$/;

/** one quoted CSV cell; text that could run as a spreadsheet formula gets a leading `'` so Excel/Sheets show it as text */
export const csvCell = (v: string | number | null | undefined): string => {
  let t = String(v ?? '');
  if (typeof v !== 'number' && FORMULA_LEAD.test(t) && !PLAIN_NEGATIVE.test(t)) t = "'" + t;
  return `"${t.replaceAll('"', '""')}"`;
};

export const csvRow = (cells: readonly (string | number | null | undefined)[]): string => cells.map(csvCell).join(',');
