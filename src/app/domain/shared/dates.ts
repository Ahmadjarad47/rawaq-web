/** ISO date helpers (yyyy-mm-dd). Pure, no Angular. */
export type IsoDate = string;
export const isoDate = (offsetDays = 0, from: Date = new Date()): IsoDate => {
  const d = new Date(from);
  d.setDate(d.getDate() + offsetDays);
  return d.toLocaleDateString('sv-SE');
};
export const today = (): IsoDate => isoDate(0);
export const addDays = (iso: IsoDate, n: number): IsoDate => isoDate(n, new Date(iso + 'T00:00:00'));
export const diffDays = (a: IsoDate, b: IsoDate): number =>
  Math.round((new Date(a + 'T00:00:00').getTime() - new Date(b + 'T00:00:00').getTime()) / 86_400_000);
/** Adds working days, skipping Friday and Saturday (Kuwait weekend). */
export const addWorkDays = (iso: IsoDate, n: number): IsoDate => {
  let d = new Date(iso + 'T00:00:00');
  let left = Math.ceil(n);
  while (left > 0) {
    d.setDate(d.getDate() + 1);
    const w = d.getDay();
    if (w !== 5 && w !== 6) left--;
  }
  return d.toLocaleDateString('sv-SE');
};
export const newId = (prefix = ''): string => prefix + Math.random().toString(36).slice(2, 9);
