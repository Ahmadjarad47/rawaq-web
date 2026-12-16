import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { I18n } from '../../../core/i18n/i18n.service';
import { DEFAULT_SPEC, DoorSpec } from '../../../shared/three/door-spec';
import { SITE_MESSAGES } from '../site.i18n';
import { DoorWall, WALL_COLORS, wallLayout } from './door-wall';

const render = (inputs: Partial<{ spec: DoorSpec; price: number | null; colorName: string; label: string }>) => {
  const i18n = TestBed.inject(I18n);
  i18n.add(SITE_MESSAGES); i18n.lang.set('ar');
  const f = TestBed.createComponent(DoorWall);
  f.componentRef.setInput('spec', inputs.spec ?? DEFAULT_SPEC);
  for (const k of ['price', 'colorName', 'label'] as const) if (k in inputs) f.componentRef.setInput(k, inputs[k]);
  f.detectChanges();
  return { f, el: f.nativeElement as HTMLElement };
};

describe('DoorWall', () => {
  it('writes the door width and height on the picture', () => {
    const { el } = render({ spec: { ...DEFAULT_SPEC, widthCm: 90, heightCm: 210 } });
    expect(el.querySelector('.dw-dim.w')?.textContent?.trim()).toBe('90 سم');
    expect(el.querySelector('.dw-dim.h')?.textContent?.trim()).toBe('210 سم');
  });

  it('shows the instant price badge only once there is a price', () => {
    expect(render({ price: null }).el.querySelector('.dw-badge.price')).toBeNull();
    const { el } = render({ price: 64 });
    expect(el.querySelector('.dw-badge.price')?.textContent).toContain('السعر الفوري');
  });

  it('repaints the wall with the chosen wall colour', () => {
    const { f, el } = render({});
    const scene = el.querySelector<HTMLElement>('.dw-scene')!;
    expect(scene.style.getPropertyValue('--wall')).toBe(WALL_COLORS[0].hex);
    const dots = el.querySelectorAll<HTMLButtonElement>('.dw-walls button');
    expect(dots.length).toBe(WALL_COLORS.length);
    dots[2].click();
    f.detectChanges();
    expect(scene.style.getPropertyValue('--wall')).toBe(WALL_COLORS[2].hex);
    expect(dots[2].getAttribute('aria-pressed')).toBe('true');
    expect(dots[0].getAttribute('aria-pressed')).toBe('false');
  });

  it('keeps the largest door and its labels inside the scene', () => {
    const big = wallLayout(150, 260), small = wallLayout(60, 180);
    expect(big.sceneH).toBeGreaterThanOrEqual(big.floor + big.outerH + 40);
    expect(big.sceneW).toBeGreaterThanOrEqual(big.outerW + 2 * 40);
    // the scene does not shrink with the door, so a bigger door really looks bigger
    expect(small.sceneH).toBe(wallLayout(90, 210).sceneH);
  });

  it('uses the door colour for the casing', () => {
    const { el } = render({ spec: { ...DEFAULT_SPEC, colorId: 'walnut' } });
    expect((el.querySelector('rect.frame') as SVGRectElement).style.fill).not.toBe('');
  });

  it('keeps the drawn room, with its size lines, when the device has no WebGL', async () => {
    const { f, el } = render({ price: 64 });
    await new Promise((r) => setTimeout(r, 0));
    f.detectChanges();
    expect(el.querySelector('canvas.dw-cv')).not.toBeNull();
    expect(el.querySelector('.dw-scene')?.classList.contains('real')).toBe(false);
    expect(el.querySelector('.dw-dim.px')).toBeNull();
    expect(el.querySelectorAll('.dw-stage .dw-dim').length).toBe(2);
  });
});
