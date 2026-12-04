import { Injectable, inject } from '@angular/core';
import { VOUCHERS } from '../../../data/ports/tokens';
import { EntityStore } from '../../../data/entity-store';
import { newId, today } from '../../../domain/shared/dates';
import { Voucher } from '../../../domain/vouchers/voucher';
import { Shortage, nextVoucherNo, normalizeLines, voucherShortages } from '../../../domain/vouchers/voucher-rules';
import { StockFacade } from '../stock/stock.facade';

export type IssueResult = { ok: true; voucher: Voucher } | { ok: false; shortages: Shortage[] };

@Injectable({ providedIn: 'root' })
export class VouchersFacade extends EntityStore<Voucher> {
  private readonly stock = inject(StockFacade);
  constructor() { super(inject(VOUCHERS)); }

  nextNo(): string { return nextVoucherNo(this.items()); }

  /** Issues a draft: refuses when any line exceeds the available stock, otherwise deducts stock. */
  async issue(v: Voucher, by: string): Promise<IssueResult> {
    await this.stock.load();
    const lines = normalizeLines(v.lines);
    const shortages = voucherShortages(lines, this.stock.items());
    if (shortages.length) return { ok: false, shortages };
    const date = today();
    for (const l of lines) await this.stock.move({ id: newId('m'), itemId: l.itemId, kind: 'out', qty: l.qty, date, ref: v.no, note: v.orderId });
    const issued: Voucher = { ...v, lines, status: 'issued', issuedBy: by };
    await this.save(issued);
    return { ok: true, voucher: issued };
  }

  /** Cancels a voucher; an issued one returns its quantities to stock. */
  async cancel(v: Voucher): Promise<Voucher> {
    if (v.status === 'issued') {
      const date = today();
      for (const l of v.lines) await this.stock.move({ id: newId('m'), itemId: l.itemId, kind: 'in', qty: l.qty, date, ref: v.no, note: 'cancel' });
    }
    const cancelled: Voucher = { ...v, status: 'cancelled' };
    await this.save(cancelled);
    return cancelled;
  }
}
