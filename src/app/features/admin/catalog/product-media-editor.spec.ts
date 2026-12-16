import { CdkDragDrop, CdkDropList } from '@angular/cdk/drag-drop';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSelect } from '@angular/material/select';
import { By } from '@angular/platform-browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { registerRawaqIcons } from '../../../core/ui/icons';
import { ApiError } from '../../../data/http/api-client';
import { ProductMediaApi } from '../../../data/http/product-media.api';
import { MediaItem } from '../../../domain/catalog/media';
import { Confirm } from '../../../shared/ui';
import { ProductMediaEditor } from './product-media-editor';

const item = (id: string, over: Partial<MediaItem> = {}): MediaItem => ({
  id, productId: 'p1', kind: 'photo', color: null, isCover: false, sortOrder: 0, altAr: null, altEn: null, tintMaterial: null, originalName: id + '.jpg', size: 1000,
  width: 1600, height: 1200, triangles: null, textureCount: null, colorOnProduct: true, createdAt: '2026-12-14T08:00:00Z', uploadedByName: null, version: '1', ...over,
});

const settle = async (): Promise<void> => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); };

interface Inputs { productId?: string | null; savedColors?: string[]; colors?: string[]; canEdit?: boolean }

describe('ProductMediaEditor (spec 28 section 11)', () => {
  let api: { list: ReturnType<typeof vi.fn>; upload: ReturnType<typeof vi.fn>; patch: ReturnType<typeof vi.fn>; reorder: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn>; objectUrl: ReturnType<typeof vi.fn> };
  let urls = 0;

  beforeEach(() => {
    urls = 0;
    Object.assign(URL, { createObjectURL: vi.fn(() => `blob:local-${++urls}`), revokeObjectURL: vi.fn() });
    api = {
      list: vi.fn(async () => [] as MediaItem[]), upload: vi.fn(), patch: vi.fn(), reorder: vi.fn(async () => [] as MediaItem[]), remove: vi.fn(async () => undefined),
      objectUrl: vi.fn(async (_p: string, id: string) => `blob:server-${id}`),
    };
  });
  afterEach(() => { TestBed.resetTestingModule(); document.body.querySelectorAll('.cdk-overlay-container').forEach((e) => e.remove()); });

  async function mount(inputs: Inputs): Promise<{ fixture: ComponentFixture<ProductMediaEditor>; el: HTMLElement; editor: ProductMediaEditor; queued: File[][] }> {
    TestBed.configureTestingModule({ providers: [
      { provide: ProductMediaApi, useValue: api }, { provide: Toast, useValue: { show: vi.fn() } }, { provide: Confirm, useValue: { ask: vi.fn(async () => true) } },
    ] });
    TestBed.runInInjectionContext(() => registerRawaqIcons());
    const fixture = TestBed.createComponent(ProductMediaEditor);
    const queued: File[][] = [];
    fixture.componentInstance.queued.subscribe((f) => queued.push(f));
    for (const [k, v] of Object.entries({ productId: null, savedColors: [], colors: [], canEdit: true, ...inputs })) fixture.componentRef.setInput(k, v);
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement, editor: fixture.componentInstance, queued };
  }

  const pick = (el: HTMLElement, selector: string, files: File[]): void => {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    Object.defineProperty(input, 'files', { value: files, configurable: true });
    input.dispatchEvent(new Event('change'));
  };
  const jpeg = (name: string): File => new File([new Uint8Array(2048)], name, { type: 'image/jpeg' });

  it('with no product id the picked photos only queue; flush(id) uploads them one by one, in order, with a progress bar per file', async () => {
    const { fixture, el, editor, queued } = await mount({ productId: null });
    pick(el, 'input.pm-photos', [jpeg('a.jpg'), jpeg('b.jpg')]);
    await settle();
    fixture.detectChanges();
    expect(api.upload).not.toHaveBeenCalled();
    expect(queued.at(-1)?.map((f) => f.name)).toEqual(['a.jpg', 'b.jpg']);
    expect(el.querySelectorAll('.pm-up').length).toBe(2);

    let release!: () => void;
    api.upload
      .mockImplementationOnce((_pid: string, _b: Blob, _n: string, _o: unknown, progress: (pct: number) => void) => new Promise((r) => { progress(40); release = () => r(item('m1', { isCover: true })); }))
      .mockResolvedValueOnce(item('m2', { sortOrder: 1 }));
    const done = editor.flush('p1');
    await settle();
    fixture.detectChanges();
    expect(api.upload).toHaveBeenCalledTimes(1);
    expect(el.querySelector('.pm-up')?.textContent).toContain('40%');
    expect(el.querySelector('.pm-up mat-progress-bar')).not.toBeNull();

    api.list.mockResolvedValue([item('m1', { isCover: true }), item('m2', { sortOrder: 1 })]);
    release();
    expect(await done).toBe(true);
    expect(api.upload.mock.calls.map((c) => [c[0], c[2], (c[3] as { kind: string }).kind])).toEqual([['p1', 'a.jpg', 'photo'], ['p1', 'b.jpg', 'photo']]);
    await settle();
    fixture.detectChanges();
    expect(el.querySelectorAll('.pm-up').length).toBe(0);
    expect(el.querySelectorAll('.pm-item').length).toBe(2);
    expect(queued.at(-1)).toEqual([]);
  });

  it('a failed upload stays in the queue with its error and «إعادة المحاولة», which sends it again to the same product', async () => {
    const { fixture, el, editor } = await mount({ productId: null });
    pick(el, 'input.pm-photos', [jpeg('small.jpg')]);
    api.upload.mockRejectedValueOnce(new ApiError(400, 'Media.TooSmall', '', '', { code: 'Media.TooSmall', minSide: 800 }));
    expect(await editor.flush('p1')).toBe(false);
    await settle();
    fixture.detectChanges();
    const row = el.querySelector('.pm-up.failed');
    expect(row?.textContent).toContain('800');
    const retry = row?.querySelector<HTMLButtonElement>('button.pm-retry');
    expect(retry?.textContent).toContain('إعادة المحاولة');

    api.upload.mockResolvedValueOnce(item('m1', { isCover: true }));
    retry!.click();
    await settle();
    fixture.detectChanges();
    expect(api.upload).toHaveBeenCalledTimes(2);
    expect(api.upload.mock.calls[1][0]).toBe('p1');
    expect(el.querySelector('.pm-up')).toBeNull();
  });

  it('with a product id a picked photo goes up at once', async () => {
    const { el } = await mount({ productId: 'p1' });
    api.upload.mockResolvedValueOnce(item('m1', { isCover: true }));
    pick(el, 'input.pm-photos', [jpeg('a.jpg')]);
    await settle();
    expect(api.upload).toHaveBeenCalledWith('p1', expect.any(Blob), 'a.jpg', expect.objectContaining({ kind: 'photo' }), expect.any(Function));
  });

  it('the colour list offers «كل الألوان» and the saved colours; a colour ticked in the form but not saved is disabled with «احفظ أولاً»', async () => {
    api.list.mockResolvedValue([item('m1', { isCover: true })]);
    const { fixture } = await mount({ productId: 'p1', savedColors: ['white'], colors: ['white', 'walnut'] });
    const select = fixture.debugElement.query(By.css('.pm-item')).query(By.directive(MatSelect)).componentInstance as MatSelect;
    const options = select.options.toArray();
    expect(options.map((o) => [o.value, o.disabled])).toEqual([['', false], ['white', false], ['walnut', true]]);
    expect(options[2]._getHostElement().textContent).toContain('احفظ أولاً');
    expect(options[0]._getHostElement().textContent).toContain('كل الألوان');
  });

  it('a photo whose colour left the product shows the warning badge', async () => {
    api.list.mockResolvedValue([item('m1', { isCover: true, color: 'oak', colorOnProduct: false })]);
    const { el } = await mount({ productId: 'p1', savedColors: ['white'], colors: ['white'] });
    expect(el.querySelector('.pm-item .pm-badge')?.textContent).toContain('اللون ليس من ألوان المنتج');
  });

  it('dropping one photo in a new place sends the new order with every live id, the model included', async () => {
    api.list.mockResolvedValue([item('a', { isCover: true }), item('b', { sortOrder: 1 }), item('c', { sortOrder: 2 }), item('g', { kind: 'model', originalName: 'door.glb', sortOrder: 3 })]);
    api.reorder.mockImplementation(async (_p: string, ids: string[]) => ids.map((id) => item(id)));
    const { fixture } = await mount({ productId: 'p1' });
    const list = fixture.debugElement.query(By.directive(CdkDropList)).injector.get(CdkDropList);
    list.dropped.emit({ previousIndex: 2, currentIndex: 0, container: list, previousContainer: list } as unknown as CdkDragDrop<MediaItem[]>);
    await settle();
    expect(api.reorder).toHaveBeenCalledWith('p1', ['c', 'a', 'b', 'g']);
  });

  it('without catalog.edit there is no drop zone and no file picker, only the info alert', async () => {
    api.list.mockResolvedValue([item('m1', { isCover: true })]);
    const { el } = await mount({ productId: 'p1', canEdit: false });
    expect(el.querySelector('.pm-drop')).toBeNull();
    expect(el.querySelector('input[type=file]')).toBeNull();
    expect(el.querySelector('app-alert')?.getAttribute('class')).toContain('info');
    expect(el.querySelectorAll('.pm-item').length).toBe(1);
  });

  it('a GLB picked before the product exists is previewed from a local blob: URL; the tint picked from its materials goes up with it', async () => {
    vi.spyOn(ProductMediaEditor.prototype as unknown as { readNames(url: string): Promise<string[]> }, 'readNames').mockResolvedValue(['Leaf', 'Frame']);
    const { fixture, el, editor } = await mount({ productId: null });
    pick(el, 'input.pm-model-input', [new File([new Uint8Array(64)], 'door.glb')]);
    await settle();
    fixture.detectChanges();
    expect(editor.modelPreview()).toEqual({ url: 'blob:local-1', tint: null });
    const tint = fixture.debugElement.query(By.css('.pm-tint')).injector.get(MatSelect);
    expect(tint.options.map((o) => o.value)).toEqual(['', 'Leaf', 'Frame']);

    tint.options.get(1)!.select(true);
    fixture.detectChanges();
    expect(editor.modelPreview()).toEqual({ url: 'blob:local-1', tint: 'Leaf' });

    const g1 = item('g1', { kind: 'model', originalName: 'door.glb', tintMaterial: 'Leaf' });
    api.upload.mockResolvedValueOnce(g1);
    api.list.mockResolvedValue([g1]);
    expect(await editor.flush('p1')).toBe(true);
    expect(api.upload).toHaveBeenCalledWith('p1', expect.any(File), 'door.glb', expect.objectContaining({ kind: 'model', tintMaterial: 'Leaf' }), expect.any(Function));
    await settle();
    // the uploaded model keeps the local preview: no second download of the same bytes
    expect(api.objectUrl).not.toHaveBeenCalledWith('p1', 'g1', 'model.glb');
    expect(editor.modelPreview()).toEqual({ url: 'blob:local-1', tint: 'Leaf' });
  });

  it('a GLB with no named materials says so; one that cannot be read says that instead (M6), and either way the tint select stays disabled', async () => {
    const readNames = vi.spyOn(ProductMediaEditor.prototype as unknown as { readNames(url: string): Promise<string[]> }, 'readNames').mockResolvedValueOnce([]);
    const { fixture, el } = await mount({ productId: null });
    const i18n = TestBed.inject(I18n);
    const hint = (): string => el.querySelector('.pm-tint-hint')?.textContent?.trim() ?? '';
    const tint = (): MatSelect => fixture.debugElement.query(By.css('.pm-tint')).injector.get(MatSelect);

    pick(el, 'input.pm-model-input', [new File([new Uint8Array(64)], 'plain.glb')]);
    await settle();
    fixture.detectChanges();
    expect(hint()).toBe(i18n.t('catalog.media.noMaterials'));
    expect(el.querySelector('.pm-tint-hint')?.classList).not.toContain('pm-warn');
    expect(tint().disabled).toBe(true);

    readNames.mockRejectedValueOnce(new Error('connect-src blocked the blob: URL'));
    pick(el, 'input.pm-model-input', [new File([new Uint8Array(64)], 'broken.glb')]);
    await settle();
    fixture.detectChanges();
    expect(hint()).toBe(i18n.t('catalog.media.readFailed'));
    expect(hint()).not.toBe(i18n.t('catalog.media.noMaterials'));
    expect(el.querySelector('.pm-tint-hint')?.classList).toContain('pm-warn');
    expect(tint().disabled).toBe(true);
  });
});
