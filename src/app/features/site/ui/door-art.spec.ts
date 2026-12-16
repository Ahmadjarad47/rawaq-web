import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { DoorArt } from './door-art';

const render = (inputs: Record<string, unknown>): HTMLElement => {
  const f = TestBed.createComponent(DoorArt);
  for (const [k, v] of Object.entries(inputs)) f.componentRef.setInput(k, v);
  f.detectChanges();
  return f.nativeElement as HTMLElement;
};

describe('DoorArt', () => {
  it('keeps the dark casing and no grain by default', () => {
    const el = render({ family: 'plain', color: 'oak' });
    expect((el.querySelector('rect.frame') as SVGRectElement).style.fill).toBe('');
    expect(el.querySelector('.grain')).toBeNull();
  });

  it('paints the casing in the given colour and lays wood grain over the leaf when asked', () => {
    const el = render({ family: 'plain', color: 'oak', frameColor: '#123456', grain: true });
    expect((el.querySelector('rect.frame') as SVGRectElement).style.fill).toBe('rgb(18, 52, 86)');
    expect(el.querySelector('.grain')).not.toBeNull();
  });

  it('leaves a concealed door without a visible casing even with a casing colour', () => {
    const el = render({ family: 'concealed', color: 'white', frameColor: '#123456' });
    const frame = el.querySelector('rect.frame') as SVGRectElement;
    expect(frame.classList.contains('hidden')).toBe(true);
    expect(frame.style.fill).toBe('');
  });

  it('gives each drawing its own grain filter id', () => {
    const a = render({ grain: true }), b = render({ grain: true });
    const ida = a.querySelector('filter')?.id, idb = b.querySelector('filter')?.id;
    expect(ida).toBeTruthy();
    expect(ida).not.toBe(idb);
  });
});
