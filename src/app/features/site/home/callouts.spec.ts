import { TestBed } from '@angular/core/testing';
import { Callouts, calloutDir } from './callouts';

describe('Callouts', () => {
  it('points away from the screen centre', () => {
    expect(calloutDir(100, 100, 1000, 800)).toEqual({ sx: -1, sy: -1 });
    expect(calloutDir(900, 700, 1000, 800)).toEqual({ sx: 1, sy: 1 });
  });

  it('renders one callout per anchor with its label and visibility', () => {
    const f = TestBed.createComponent(Callouts);
    f.componentRef.setInput('anchors', [{ id: 'core', x: 10, y: 20, visible: true }, { id: 'skin', x: 50, y: 60, visible: false }]);
    f.componentRef.setInput('labels', { core: 'Core', skin: 'Skin' });
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const items = el.querySelectorAll('.co');
    expect(items.length).toBe(2);
    expect(items[0].classList.contains('vis')).toBe(true);
    expect(items[1].classList.contains('vis')).toBe(false);
    expect(items[0].querySelector('.lb')?.textContent).toContain('Core');
  });
});
