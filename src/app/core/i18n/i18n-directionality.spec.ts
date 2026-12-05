import { TestBed } from '@angular/core/testing';
import { Directionality } from '@angular/cdk/bidi';
import { I18n } from './i18n.service';
import { I18nDirectionality } from './i18n-directionality';

describe('I18nDirectionality', () => {
  it('follows the language signal and emits changes', () => {
    TestBed.configureTestingModule({ providers: [{ provide: Directionality, useClass: I18nDirectionality }] });
    const i18n = TestBed.inject(I18n);
    const dir = TestBed.inject(Directionality);
    const seen: string[] = [];
    dir.change.subscribe((d) => seen.push(d));

    i18n.lang.set('ar');
    TestBed.tick();
    expect(dir.value).toBe('rtl');

    i18n.lang.set('en');
    TestBed.tick();
    expect(dir.value).toBe('ltr');
    expect(seen.at(-1)).toBe('ltr');

    i18n.lang.set('ar');
    TestBed.tick();
    expect(dir.value).toBe('rtl');
    expect(seen.at(-1)).toBe('rtl');
  });
});
