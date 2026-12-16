import { TestBed } from '@angular/core/testing';
import { I18n } from '../i18n/i18n.service';
import { COMMON } from '../../i18n/common';
import { I18nPaginatorIntl } from './paginator-intl';

describe('I18nPaginatorIntl', () => {
  let intl: I18nPaginatorIntl;
  let i18n: I18n;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [I18nPaginatorIntl] });
    i18n = TestBed.inject(I18n);
    i18n.add(COMMON);
    i18n.lang.set('ar');
    intl = TestBed.inject(I18nPaginatorIntl);
  });

  it('labels follow the language', () => {
    expect(intl.itemsPerPageLabel).toBe('عدد الصفوف:');
    i18n.lang.set('en');
    TestBed.tick();
    expect(intl.itemsPerPageLabel).toBe('Rows per page:');
  });

  it('the range is isolated left-to-right inside Arabic and counts from 1', () => {
    expect(intl.getRangeLabel(0, 10, 12)).toBe('\u20661 – 10\u2069 من 12');
    expect(intl.getRangeLabel(1, 10, 12)).toBe('\u206611 – 12\u2069 من 12');
    expect(intl.getRangeLabel(0, 10, 0)).toBe('0 من 0');
  });
});
