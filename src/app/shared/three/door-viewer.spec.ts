import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18n } from '../../core/i18n/i18n.service';
import { DEFAULT_SPEC } from './door-spec';
import { DoorViewer, FIRST_MODEL_WAIT_MS } from './door-viewer';

/** the engine calls the viewer makes; `setModel` hands back a load the test settles (a slow model) */
const fakeEngine = () => {
  let land!: (ok: boolean) => void;
  const engine = {
    hasModel: false,
    setModel: vi.fn(() => new Promise<boolean>((r) => { land = (ok) => { engine.hasModel = ok; r(ok); }; })),
    setSpec: vi.fn(), setMode: vi.fn(), setWall: vi.fn(), setAutoRotate: vi.fn(), setUnit: vi.fn(), setLabels: vi.fn(), setDimensions: vi.fn(), setPerson: vi.fn(),
    resize: vi.fn(), setActive: vi.fn(), applyTheme: vi.fn(), dispose: vi.fn(), toggleOpen: vi.fn(),
  };
  return { engine, land: (ok: boolean) => land(ok) };
};

/** reports every observed element in view at once */
class InViewObserver {
  constructor(private readonly cb: (e: Array<{ isIntersecting: boolean }>) => void) {}
  observe(): void { this.cb([{ isIntersecting: true }]); }
  disconnect(): void { /* nothing to stop */ }
}
class NoopResizeObserver { observe(): void { /* no layout in jsdom */ } disconnect(): void { /* nothing to stop */ } }

describe('DoorViewer: the first uploaded model (spec 28 section 11, T13)', () => {
  let fixture: ComponentFixture<DoorViewer>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('IntersectionObserver', InViewObserver);
    vi.stubGlobal('ResizeObserver', NoopResizeObserver);
    vi.stubGlobal('requestIdleCallback', (cb: () => void) => setTimeout(cb, 0));
    // jsdom has no WebGL: the viewer only asks whether a context can be had, the fake engine does the drawing
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as RenderingContext);
  });
  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  async function mount(modelUrl: string | null): Promise<{ el: HTMLElement; land: (ok: boolean) => void; engine: ReturnType<typeof fakeEngine>['engine'] }> {
    const { engine, land } = fakeEngine();
    vi.spyOn(DoorViewer.prototype as unknown as { createEngine(c: HTMLCanvasElement): Promise<unknown> }, 'createEngine').mockResolvedValue(engine);
    fixture = TestBed.createComponent(DoorViewer);
    fixture.componentRef.setInput('spec', DEFAULT_SPEC);
    fixture.componentRef.setInput('modelUrl', modelUrl);
    fixture.componentRef.setInput('tintMaterial', 'Leaf');
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, land, engine };
  }

  const skeleton = (el: HTMLElement): boolean => !!el.querySelector('.skel');
  /** the open/close button: the generated door has it, the uploaded model (one static piece) does not */
  const openButton = (el: HTMLElement): boolean =>
    [...el.querySelectorAll('.bar button')].some((b) => b.getAttribute('aria-label') === TestBed.inject(I18n).t('three.open'));

  it('keeps the skeleton while the first model loads, shows the generated door after 10 s, and swaps the model in when it lands late', async () => {
    const { el, land, engine } = await mount('blob:model');
    expect(engine.setModel).toHaveBeenCalledWith('blob:model', 'Leaf');
    expect(skeleton(el)).toBe(true);

    await vi.advanceTimersByTimeAsync(FIRST_MODEL_WAIT_MS - 1);
    fixture.detectChanges();
    expect(skeleton(el)).toBe(true);

    await vi.advanceTimersByTimeAsync(1);
    fixture.detectChanges();
    // the generated door is on screen (it can open), the skeleton is gone
    expect(skeleton(el)).toBe(false);
    expect(el.querySelector('.bar')).not.toBeNull();
    expect(openButton(el)).toBe(true);

    land(true);
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    // the late model took the door's place: one static piece, so no open/close
    expect(openButton(el)).toBe(false);
    expect(skeleton(el)).toBe(false);
  });

  it('a model that lands within the wait replaces the skeleton straight away, the generated door never showing', async () => {
    const { el, land } = await mount('blob:model');
    await vi.advanceTimersByTimeAsync(2000);
    fixture.detectChanges();
    expect(skeleton(el)).toBe(true);

    land(true);
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(skeleton(el)).toBe(false);
    expect(openButton(el)).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});
