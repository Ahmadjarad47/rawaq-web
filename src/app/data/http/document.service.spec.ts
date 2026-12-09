import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18n } from '../../core/i18n/i18n.service';
import { COMMON } from '../../i18n/common';
import { ApiError } from './api-client';
import { DocumentService, DocumentsUnavailableError, documentErrorText, filenameFromDisposition } from './document.service';
import { nextRequest } from './testing';

describe('filenameFromDisposition', () => {
  it('reads a quoted, an unquoted and a missing name', () => {
    expect(filenameFromDisposition('inline; filename="INV-2026-00012.pdf"')).toBe('INV-2026-00012.pdf');
    expect(filenameFromDisposition('attachment; filename=orders.xlsx')).toBe('orders.xlsx');
    expect(filenameFromDisposition('inline')).toBeNull();
    expect(filenameFromDisposition(null)).toBeNull();
    expect(filenameFromDisposition('')).toBeNull();
  });
  it('prefers the RFC 5987 filename* (percent-encoded UTF-8) over the plain one', () => {
    expect(filenameFromDisposition('attachment; filename="fallback.pdf"; filename*=UTF-8\'\'%D9%81%D8%A7%D8%AA%D9%88%D8%B1%D8%A9.pdf')).toBe('فاتورة.pdf');
    expect(filenameFromDisposition('inline; filename*=utf-8\'\'RCT-2026-00031.pdf')).toBe('RCT-2026-00031.pdf');
  });
  it('unescapes quoted pairs, ignores a broken escape and never returns a path', () => {
    expect(filenameFromDisposition('inline; filename="a\\"b.pdf"')).toBe('a"b.pdf');
    expect(filenameFromDisposition('inline; filename="ok.pdf"; filename*=UTF-8\'\'%E0%A4%A.pdf')).toBe('ok.pdf');
    expect(filenameFromDisposition('inline; filename="../../etc/passwd"')).toBe('passwd');
    expect(filenameFromDisposition('inline; filename="C:\\\\temp\\\\x.pdf"')).toBe('x.pdf');
  });
});

describe('DocumentService', () => {
  let ctrl: HttpTestingController;
  let docs: DocumentService;
  let created: string[];
  let clicked: { href: string; download: string }[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    ctrl = TestBed.inject(HttpTestingController);
    docs = TestBed.inject(DocumentService);
    created = [];
    URL.createObjectURL = vi.fn((b: Blob | MediaSource) => { created.push((b as Blob).type); return 'blob:test/' + created.length; });
    URL.revokeObjectURL = vi.fn();
    clicked = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { clicked.push({ href: this.href, download: this.download }); });
  });
  afterEach(() => vi.restoreAllMocks());

  const pdf = (name = 'INV-2026-00012.pdf') => ({ headers: { 'Content-Disposition': `inline; filename="${name}"`, 'Content-Type': 'application/pdf' } });
  const fakeTab = () => ({ closed: false, close: vi.fn(), opener: {} as unknown, location: { href: '' } });

  it('fetch GETs the blob with the params (empty ones dropped) and reads the file name from Content-Disposition', async () => {
    const p = docs.fetch('/orders/o1/invoice.pdf', { lang: 'en', skip: undefined, none: '' });
    const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/o1/invoice.pdf');
    expect(req.request.method).toBe('GET');
    expect(req.request.responseType).toBe('blob');
    expect(req.request.params.get('lang')).toBe('en');
    expect(req.request.params.has('skip')).toBe(false);
    expect(req.request.params.has('none')).toBe(false);
    req.flush(new Blob(['%PDF'], { type: 'application/pdf' }), pdf());
    const f = await p;
    expect(f.filename).toBe('INV-2026-00012.pdf');
    expect(f.blob.size).toBe(4);
  });

  it('a failed request becomes an ApiError with the problem+json code read out of the blob', async () => {
    const p = docs.fetch('/orders/o1/payments/x/receipt.pdf', { lang: 'ar' });
    const req = await nextRequest(ctrl, (r) => r.url.endsWith('/receipt.pdf'));
    req.flush(new Blob([JSON.stringify({ code: 'Payment.NotFound', title: 'غير موجود', detail: 'الدفعة غير موجودة' })], { type: 'application/problem+json' }), { status: 404, statusText: 'Not Found' });
    const e = await p.catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ status: 404, code: 'Payment.NotFound', detail: 'الدفعة غير موجودة' });
  });

  it('a non-JSON error body still gives the status', async () => {
    const p = docs.fetch('/x');
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/x')).flush(new Blob(['<html>'], { type: 'text/html' }), { status: 502, statusText: 'Bad Gateway' });
    expect(await p.catch((x: unknown) => x)).toMatchObject({ status: 502 });
  });

  it('openPdf opens the tab inside the click (before the request), then points it at the blob', async () => {
    const tab = fakeTab();
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    const p = docs.openPdf('/orders/o1/invoice.pdf', { lang: 'ar' }, 'fallback.pdf');
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith('', '_blank');
    expect(tab.opener).toBeNull();
    (await nextRequest(ctrl, (r) => r.url.endsWith('/invoice.pdf'))).flush(new Blob(['%PDF'], { type: 'application/pdf' }), pdf());
    expect(await p).toBe('opened');
    expect(tab.location.href).toBe('blob:test/1');
    expect(created).toEqual(['application/pdf']);
    expect(clicked).toEqual([]);
  });

  it('a blocked popup falls back to a download with the server file name (or the fallback name)', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    const p = docs.openPdf('/orders/o1/invoice.pdf', { lang: 'en' }, 'fallback.pdf');
    (await nextRequest(ctrl, (r) => r.url.endsWith('/invoice.pdf'))).flush(new Blob(['%PDF'], { type: 'application/pdf' }), pdf('proforma-ORD-2026-00001.pdf'));
    expect(await p).toBe('downloaded');
    expect(clicked).toHaveLength(1);
    expect(clicked[0].download).toBe('proforma-ORD-2026-00001.pdf');
    expect(clicked[0].href).toContain('blob:test/1');

    const p2 = docs.openPdf('/orders/o2/invoice.pdf', {}, 'fallback.pdf');
    (await nextRequest(ctrl, (r) => r.url.endsWith('/o2/invoice.pdf'))).flush(new Blob(['%PDF'], { type: 'application/pdf' }));
    expect(await p2).toBe('downloaded');
    expect(clicked[1].download).toBe('fallback.pdf');
  });

  it('a tab the user closed while the file was loading also falls back to the download', async () => {
    const tab = fakeTab();
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    const p = docs.openPdf('/orders/o1/invoice.pdf', {}, 'f.pdf');
    tab.closed = true;
    (await nextRequest(ctrl, (r) => r.url.endsWith('/invoice.pdf'))).flush(new Blob(['%PDF'], { type: 'application/pdf' }), pdf());
    expect(await p).toBe('downloaded');
  });

  it('a body without a PDF content type is still handed to the tab as application/pdf', async () => {
    const tab = fakeTab();
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    const p = docs.openPdf('/orders/o1/invoice.pdf', {}, 'f.pdf');
    (await nextRequest(ctrl, (r) => r.url.endsWith('/invoice.pdf'))).flush(new Blob(['%PDF'], { type: 'application/octet-stream' }));
    await p;
    expect(created).toEqual(['application/pdf']);
  });

  it('a failed request closes the blank tab and rejects', async () => {
    const tab = fakeTab();
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    const p = docs.openPdf('/orders/o1/invoice.pdf', {}, 'f.pdf');
    (await nextRequest(ctrl, (r) => r.url.endsWith('/invoice.pdf'))).flush(new Blob([JSON.stringify({ code: 'Order.NotFound' })], { type: 'application/json' }), { status: 404, statusText: 'Not Found' });
    await expect(p).rejects.toMatchObject({ status: 404, code: 'Order.NotFound' });
    expect(tab.close).toHaveBeenCalledTimes(1);
    expect(clicked).toEqual([]);
  });

  it('download saves the file under the server name and resolves it; the fallback name covers a missing header', async () => {
    const p = docs.download('/orders/export', { format: 'xlsx', status: 'all' }, 'orders.xlsx');
    const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/orders/export');
    expect(req.request.params.get('format')).toBe('xlsx');
    req.flush(new Blob(['PK'], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), { headers: { 'Content-Disposition': 'attachment; filename="orders-2026-12-08.xlsx"' } });
    expect(await p).toBe('orders-2026-12-08.xlsx');
    expect(clicked[0].download).toBe('orders-2026-12-08.xlsx');

    const p2 = docs.download('/stock/export', { format: 'xlsx' }, 'stock.xlsx');
    (await nextRequest(ctrl, (r) => r.url === '/api/v1/stock/export')).flush(new Blob(['PK']));
    expect(await p2).toBe('stock.xlsx');
  });
});

describe('documentErrorText', () => {
  const i18n = (): I18n => { TestBed.configureTestingModule({}); const i = TestBed.inject(I18n); i.add(COMMON); i.lang.set('en'); return i; };
  it('the demo build (no server) gets the friendly note', () => {
    expect(documentErrorText(new DocumentsUnavailableError(), i18n())).toContain('Available when connected to the server');
  });
  it('network, forbidden and server problems read right', () => {
    const t = i18n();
    expect(documentErrorText(new ApiError(0, 'Network.Unreachable', 'x', ''), t)).toBe('Could not reach the server');
    expect(documentErrorText(new ApiError(403, 'Auth.Forbidden', 'x', ''), t)).toBe('You do not have permission for this action');
    expect(documentErrorText(new ApiError(409, 'Order.Cancelled', 'ملغى', 'الطلب ملغى'), t)).toBe('الطلب ملغى');
    expect(documentErrorText(new ApiError(500, 'Http.500', '', ''), t)).toBe('Could not create the file, please try again');
  });
});
