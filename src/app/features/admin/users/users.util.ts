export function downloadCsv(content: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

/** ISO yyyy-mm-dd -> local Date (no timezone shift); '' / invalid -> null */
export function isoToDate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}
/** Date -> ISO yyyy-mm-dd from local components; null -> '' */
export function dateToIso(d: Date | null): string {
  if (!d || isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** two-step sign-in of a user, as the lists say it */
export const mfaKey = (u: { mfaEnabled: boolean; mfaRequired?: boolean }): string => (u.mfaEnabled ? 'users.mfa.on' : u.mfaRequired ? 'users.mfa.waiting' : 'users.mfa.off');
