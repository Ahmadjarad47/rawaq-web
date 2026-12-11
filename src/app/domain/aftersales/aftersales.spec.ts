import { canTransition, chargeProblem, daysBetween, doorCode, isLive, maintenanceDue, needsNote, noteOk, phoneOk, ticketProblems } from './aftersales';

describe('after-sales domain', () => {
  it('follows the status graph of R11', () => {
    expect(canTransition('open', 'scheduled')).toBe(true);
    expect(canTransition('scheduled', 'scheduled')).toBe(true);
    expect(canTransition('scheduled', 'open')).toBe(true);
    expect(canTransition('open', 'open')).toBe(false);
    for (const to of ['done', 'closed', 'cancelled'] as const) { expect(canTransition('open', to)).toBe(true); expect(canTransition('scheduled', to)).toBe(true); }
    for (const from of ['done', 'closed', 'cancelled'] as const) for (const to of ['open', 'scheduled', 'done', 'closed', 'cancelled'] as const) expect(canTransition(from, to)).toBe(false);
    expect(isLive('open')).toBe(true);
    expect(isLive('done')).toBe(false);
  });

  it('asks for a note of 3 to 500 characters on done and closed only (R13)', () => {
    expect(needsNote('done')).toBe(true);
    expect(needsNote('closed')).toBe(true);
    expect(needsNote('cancelled')).toBe(false);
    expect(noteOk('ok')).toBe(false);
    expect(noteOk('  ok! ')).toBe(true);
    expect(noteOk('x'.repeat(501))).toBe(false);
  });

  it('records an amount only outside the warranty (R10)', () => {
    expect(chargeProblem(true, 15)).toBe('inWarranty');
    expect(chargeProblem(true, 0)).toBeNull();
    expect(chargeProblem(false, 15)).toBeNull();
    expect(chargeProblem(false, -1)).toBe('invalid');
    expect(chargeProblem(false, 1.2345)).toBe('invalid');
    expect(chargeProblem(false, null)).toBeNull();
  });

  it('validates a request like the API (R7)', () => {
    expect(ticketProblems('منى الحربي', '+965 9900 1122', 'الباب يحتك بالأرضية')).toEqual([]);
    expect(ticketProblems('م', '12', 'قصير')).toEqual(['name', 'phone', 'description']);
    expect(phoneOk('9900 1122')).toBe(true);
    expect(phoneOk('123456')).toBe(false);
  });

  it('counts days and decides when the maintenance is due', () => {
    expect(daysBetween('2026-12-11', '2026-12-31')).toBe(20);
    expect(daysBetween('2026-12-11', '2026-12-01')).toBe(-10);
    expect(maintenanceDue('2026-12-11', '2026-12-11')).toBe(true);
    expect(maintenanceDue('2026-12-12', '2026-12-11')).toBe(false);
    expect(maintenanceDue(null, '2026-12-11')).toBe(false);
  });

  it('writes the unit code as order-line-unit', () => { expect(doorCode('ORD-2026-00042', 1, 3)).toBe('ORD-2026-00042-1-3'); });
});
