import { Injectable, inject } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { DATA_MODE } from '../../../data/data.config';
import { VOUCHERS } from '../../../data/ports/tokens';
import { EntityStore } from '../../../data/entity-store';
import { ApiError } from '../../../data/http/api-client';
import { CRM_ERR_MESSAGES } from '../../../data/http/crm.errors';
import { InventoryApi } from '../../../data/http/inventory.api';
import { INVENTORY_ERR_MESSAGES, inventoryErrorText, isInventoryConflict } from '../../../data/http/inventory.errors';
import { shortagesFromError } from '../../../data/http/inventory.mapper';
import { newId, today } from '../../../domain/shared/dates';
import { Voucher } from '../../../domain/vouchers/voucher';
import { Shortage, nextVoucherNo, normalizeLines, voucherShortages } from '../../../domain/vouchers/voucher-rules';
import { StockFacade } from '../stock/stock.facade';

const HTTP = DATA_MODE === 'http';

export type IssueResult = { ok: true; voucher: Voucher } | { ok: false; shortages: (Shortage & { itemName?: string })[] };

/**
 * Issue vouchers. mock: the localStorage repository + the client-side stock moves.
 * http: list rows (no lines; open one with `openDetail`), and every change is ONE command whose answer (the full voucher) replaces the stored one:
 * create (optionally `issueNow`: save + issue atomically), update, issue (the server posts the `out` moves or answers 422 `Voucher.Shortage`),
 * cancel (an issued voucher gets its quantities back, needs vouchers.approve) and delete (drafts). After a command that moves stock the stock list is re-read.
 */
@Injectable({ providedIn: 'root' })
export class VouchersFacade extends EntityStore<Voucher> {
  private readonly api = HTTP ? inject(InventoryApi) : null;
  private readonly stock = inject(StockFacade);
  private readonly i18n = inject(I18n);
  constructor() { super(inject(VOUCHERS)); this.i18n.add(CRM_ERR_MESSAGES); this.i18n.add(INVENTORY_ERR_MESSAGES); }

  /** mock only: the server numbers vouchers (`ISS-NNNN`) when they are created */
  nextNo(): string { return nextVoucherNo(this.items()); }

  /** http: the voucher with its lines (names, units, costs) for the form / print sheet; no-op in mock */
  async openDetail(id: string): Promise<Voucher | undefined> {
    if (!this.api) return this.byId(id);
    const cur = this.byId(id);
    if (cur?.lines.length) return cur;
    try { const v = await this.api.getVoucher(id); this.upsertLocal(v); return v; } catch (e) { await this.recover(e); throw e; }
  }

  /** a new voucher; `issueNow` saves and issues in one atomic call (a shortage saves nothing and uses no number) */
  async create(v: Voucher, issueNow = false, by?: string): Promise<IssueResult> {
    const api = this.api;
    if (!api) {
      const saved = await super.save({ ...v, no: v.no || this.nextNo(), lines: normalizeLines(v.lines) });
      return issueNow ? this.issue(saved, by ?? '') : { ok: true, voucher: saved };
    }
    return this.shortageAware(async () => {
      const created = await api.createVoucher(v, { issueNow, issuedBy: by });
      this.upsertLocal(created);
      if (issueNow) await this.stock.refresh().catch(() => undefined);
      return created;
    });
  }

  /** the draft's header and lines (If-Match) */
  async update(v: Voucher): Promise<Voucher> {
    const api = this.api;
    if (!api) return super.save(v);
    const cur = this.byId(v.id);
    let saved: Voucher;
    try { saved = await api.updateVoucher({ ...v, version: cur?.version ?? v.version }); } catch (e) { await this.recover(e); throw e; }
    this.upsertLocal(saved);
    return saved;
  }

  /** create or update (http routes it by whether the server already knows the voucher) */
  override async save(v: Voucher): Promise<Voucher> {
    if (!this.api) return super.save(v);
    if (this.byId(v.id)) return this.update(v);
    const r = await this.create(v);
    if (!r.ok) throw new Error('unreachable: a plain create has no stock check');
    return r.voucher;
  }

  /** Issues a draft: refuses when any line exceeds the available stock, otherwise deducts stock. http: ONE POST /vouchers/{id}/issue. */
  async issue(v: Voucher, by: string): Promise<IssueResult> {
    const api = this.api;
    if (api) {
      const cur = this.byId(v.id) ?? v;
      return this.shortageAware(async () => {
        const issued = await api.issueVoucher(cur, by);
        this.upsertLocal(issued);
        await this.stock.refresh().catch(() => undefined);
        return issued;
      });
    }
    await this.stock.load();
    const lines = normalizeLines(v.lines);
    const shortages = voucherShortages(lines, this.stock.items());
    if (shortages.length) return { ok: false, shortages };
    const date = today();
    for (const l of lines) await this.stock.move({ id: newId('m'), itemId: l.itemId, kind: 'out', qty: l.qty, date, ref: v.no, note: v.orderId });
    const issued: Voucher = { ...v, lines, status: 'issued', issuedBy: by };
    await super.save(issued);
    return { ok: true, voucher: issued };
  }

  /** Cancels a voucher; an issued one returns its quantities to stock (http: ONE POST /vouchers/{id}/cancel, the server posts the `in` moves). */
  async cancel(v: Voucher): Promise<Voucher> {
    const api = this.api;
    if (api) {
      const cur = this.byId(v.id) ?? v;
      let out: Voucher;
      try { out = await api.cancelVoucher(cur); } catch (e) { await this.recover(e); throw e; }
      this.upsertLocal(out);
      if (cur.status === 'issued') await this.stock.refresh().catch(() => undefined);
      return out;
    }
    if (v.status === 'issued') {
      const date = today();
      for (const l of v.lines) await this.stock.move({ id: newId('m'), itemId: l.itemId, kind: 'in', qty: l.qty, date, ref: v.no, note: 'cancel' });
    }
    const cancelled: Voucher = { ...v, status: 'cancelled' };
    await super.save(cancelled);
    return cancelled;
  }

  /** http: DELETE (drafts only) */
  override async remove(id: string): Promise<void> {
    const v = this.byId(id);
    if (!this.api || !v) return super.remove(id);
    try { await this.api.removeVoucher(v); } catch (e) { await this.recover(e); throw e; }
    this.removeLocal(id);
  }

  /** the (ar/en) words of an API failure, for the toast */
  errorText(e: unknown): string { return inventoryErrorText(e, this.i18n, (id) => this.stock.byId(id)?.name); }

  /** runs an issuing command: a 422 `Voucher.Shortage` becomes `{ok:false, shortages}` (nothing was posted); the stock list is refreshed then */
  private async shortageAware(run: () => Promise<Voucher>): Promise<IssueResult> {
    try { return { ok: true, voucher: await run() }; } catch (e) {
      const a = ApiError.from(e);
      if (a.code === 'Voucher.Shortage') { await this.stock.refresh().catch(() => undefined); return { ok: false, shortages: shortagesFromError(a.body) }; }
      await this.recover(e);
      throw e;
    }
  }
  /** a stale version / a state changed elsewhere: re-read the list (and the stock the voucher moves) */
  private async recover(e: unknown): Promise<void> {
    if (isInventoryConflict(e)) await this.refresh().catch(() => undefined);
  }
}
