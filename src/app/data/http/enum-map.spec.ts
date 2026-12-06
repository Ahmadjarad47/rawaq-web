import { describe, expect, it } from 'vitest';
import { activityKindFromApi, activityKindToApi, camelToKebab, enumFromApi, enumToApi, kebabToCamel, lookupKindFromApi, lookupKindToApi } from './enum-map';

describe('enum-map', () => {
  it('maps snake <-> kebab', () => {
    expect(enumToApi('in_progress')).toBe('in-progress');
    expect(enumToApi('on_the_way')).toBe('on-the-way');
    expect(enumFromApi('on-the-way')).toBe('on_the_way');
    expect(enumFromApi('done')).toBe('done');
  });
  it('maps lookup kinds camel <-> kebab', () => {
    expect(lookupKindToApi('customerType')).toBe('customer-type');
    expect(lookupKindFromApi('customer-type')).toBe('customerType');
    expect(camelToKebab('color')).toBe('color');
    expect(kebabToCamel('a-b-c')).toBe('aBC');
  });
  it('maps activity kind pay <-> payment', () => {
    expect(activityKindToApi('pay')).toBe('payment');
    expect(activityKindFromApi('payment')).toBe('pay');
    expect(activityKindToApi('stage_change')).toBe('stage-change');
    expect(activityKindFromApi('order')).toBe('order');
  });
});
