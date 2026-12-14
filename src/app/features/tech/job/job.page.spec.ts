import { ComponentRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { OutboxEntry } from '../../../domain/tech/outbox';
import { TechJob, TechMe } from '../../../domain/tech/tech';
import { Loaded, TechData } from '../data/tech-data';
import { TechDialog } from '../ui/tech-ui';
import JobPage from './job.page';

const job = (over: Partial<TechJob> = {}): TechJob => ({
  id: 'j1', orderId: 'o1', orderNo: 'ORD-2026-00001', kind: 'installation', status: 'planned', date: '2026-12-14', window: 'am', address: 'الجابرية قطعة 1', version: '5',
  team: { id: 't1', name: 'فريق أ', members: ['بدر'] }, customer: { name: 'خالد', phone: '99887766', whatsappUrl: 'https://wa.me/96599887766' },
  doors: [{ lineNo: 1, product: 'باب داخلي', productEn: 'Interior door', color: 'أبيض', colorEn: 'White', size: '90 × 210', qty: 2, unitCodes: ['ORD-1-1-1', 'ORD-1-1-2'] }],
  doorCount: 2, photos: 0, signatureRequired: false, signature: null, allowedStatuses: ['on-the-way', 'done', 'failed'], fieldNotes: [], ...over,
});

const me: TechMe = {
  id: 'u1', name: 'بدر', email: 'b@x', today: '2026-12-14', teams: [], can: { editJobs: true, viewVisits: true, editVisits: true }, signature: { delivery: false, installation: true },
};

const settle = async (): Promise<void> => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); };

async function mount(value: TechJob, can = true) {
  const loaded: Loaded<TechJob> = { value, at: '2026-12-14T08:00:00Z', fresh: true, error: null };
  const data = {
    me: signal<TechMe | null>({ ...me, can: { ...me.can, editJobs: can } }),
    sync: { entries: signal<OutboxEntry[]>([]), revision: signal(0) },
    job: vi.fn(async () => loaded),
    photos: vi.fn(async () => ({ value: [], at: null, fresh: true, error: null })),
    setJobStatus: vi.fn(async () => undefined),
    sign: vi.fn(async () => undefined),
    addJobNote: vi.fn(async () => undefined),
  };
  TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: TechData, useValue: data }] });
  const dialog = TestBed.inject(TechDialog);
  vi.spyOn(dialog, 'ask').mockResolvedValue(true);
  const fixture = TestBed.createComponent(JobPage);
  (fixture.componentRef as ComponentRef<JobPage>).setInput('id', 'j1');
  fixture.detectChanges();
  await settle();
  fixture.detectChanges();
  return { fixture, data, dialog, el: fixture.nativeElement as HTMLElement };
}

const statusButtons = (el: HTMLElement): HTMLButtonElement[] => [...el.querySelectorAll<HTMLButtonElement>('.status button')];

describe('JobPage (spec 17 R4, R5)', () => {
  it('shows the customer links, the doors and one button per status the server allows, in a fixed order', async () => {
    const { el } = await mount(job());
    expect(el.querySelector('a[href="tel:99887766"]')).not.toBeNull();
    expect(el.querySelector('a[href="https://wa.me/96599887766"]')).not.toBeNull();
    expect(el.querySelector('a[href^="https://www.google.com/maps/search/"]')).not.toBeNull();
    expect(el.textContent).toContain('ORD-1-1-1');
    expect(statusButtons(el).length).toBe(3);
    expect(statusButtons(el)[0].classList).toContain('primary');
    expect(statusButtons(el)[2].classList).toContain('danger');
  });

  it('queues "on the way" with the version it was read at, without asking', async () => {
    const { el, data, dialog } = await mount(job());
    statusButtons(el)[0].click();
    await settle();
    expect(dialog.ask).not.toHaveBeenCalled();
    expect(data.setJobStatus).toHaveBeenCalledWith(expect.objectContaining({ id: 'j1', version: '5' }), 'on-the-way');
  });

  it('asks before "done", and opens the signature instead when the customer must sign first', async () => {
    const plain = await mount(job());
    statusButtons(plain.el)[1].click();
    await settle();
    expect(plain.dialog.ask).toHaveBeenCalled();
    expect(plain.data.setJobStatus).toHaveBeenCalledWith(expect.anything(), 'done');

    TestBed.resetTestingModule();
    const signed = await mount(job({ signatureRequired: true }));
    statusButtons(signed.el)[1].click();
    await settle();
    signed.fixture.detectChanges();
    expect(signed.data.setJobStatus).not.toHaveBeenCalled();
    expect(signed.el.querySelector('app-tech-sign')).not.toBeNull();
  });

  it('has no status buttons for a finished job or a user who cannot edit jobs', async () => {
    expect(statusButtons((await mount(job({ status: 'done', allowedStatuses: [] }))).el).length).toBe(0);
    TestBed.resetTestingModule();
    expect(statusButtons((await mount(job(), false)).el).length).toBe(0);
  });
});
