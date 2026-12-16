import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { I18n } from '../../../core/i18n/i18n.service';
import { SITE_MESSAGES } from '../site.i18n';
import { PreviewKind, PreviewSwitch, previewKinds, resolveView } from './preview-switch';

describe('previewKinds / resolveView', () => {
  it('offers the photos first when the colour has photos, otherwise the wall view first; 3D is always last', () => {
    expect(previewKinds(true)).toEqual(['photos', 'wall', '3d']);
    expect(previewKinds(false)).toEqual(['wall', '3d']);
  });

  it('keeps the customer\'s choice while it is offered and falls back to the first kind when it is not', () => {
    expect(resolveView(null, ['wall', '3d'])).toBe('wall');
    expect(resolveView('3d', ['wall', '3d'])).toBe('3d');
    expect(resolveView('photos', ['wall', '3d'])).toBe('wall');
  });
});

describe('PreviewSwitch', () => {
  const render = (kinds: PreviewKind[], value: PreviewKind) => {
    const i18n = TestBed.inject(I18n);
    i18n.add(SITE_MESSAGES); i18n.lang.set('ar');
    const f = TestBed.createComponent(PreviewSwitch);
    f.componentRef.setInput('kinds', kinds);
    f.componentRef.setInput('value', value);
    f.detectChanges();
    return f;
  };

  it('draws one labelled button per kind and marks the current one', () => {
    const f = render(['photos', 'wall', '3d'], 'wall');
    const b = [...(f.nativeElement as HTMLElement).querySelectorAll('button')];
    expect(b.map((x) => x.textContent?.trim())).toEqual(['الصور', 'على الجدار', 'عرض 3D']);
    expect(b.map((x) => x.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
  });

  it('switches the value on click', () => {
    const f = render(['wall', '3d'], 'wall');
    (f.nativeElement as HTMLElement).querySelectorAll('button')[1].click();
    f.detectChanges();
    expect(f.componentInstance.value()).toBe('3d');
    expect((f.nativeElement as HTMLElement).querySelectorAll('button')[1].getAttribute('aria-pressed')).toBe('true');
  });
});
