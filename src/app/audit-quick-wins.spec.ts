import { describe, expect, it } from 'vitest';
import { botTrap } from './data/http/bot-trap';
import { isSafeExternal } from './features/admin/shell/notification-bell';
import { isoToDate } from './features/admin/users/users.util';
import { safeText } from './shared/ui/apex-chart';

describe('audit quick wins', () => {
  it('isoToDate reads a stored date (the regex had lost its backslashes)', () => {
    const d = isoToDate('2026-12-16');
    expect(d && [d.getFullYear(), d.getMonth() + 1, d.getDate()]).toEqual([2026, 12, 16]);
    expect(isoToDate('')).toBeNull();
  });

  it('notification links open in a new tab only over https', () => {
    expect(isSafeExternal('https://wa.me/96550000000')).toBe(true);
    expect(isSafeExternal('javascript:alert(1)')).toBe(false);
    expect(isSafeExternal('http://example.com')).toBe(false);
    expect(isSafeExternal('data:text/html,x')).toBe(false);
  });

  it('chart labels, categories and series names carry no markup into the ApexCharts innerHTML', () => {
    const o = safeText({ labels: ['<img src=x onerror=alert(1)>سعر'], xaxis: { categories: ['<b>a</b>'] }, series: [{ name: '<svg onload=x>', data: [1] }] });
    expect(o.labels).toEqual(['img src=x onerror=alert(1)سعر']);
    expect((o.xaxis as { categories: string[] }).categories).toEqual(['ba/b']);
    expect((o.series as { name: string }[])[0].name).toEqual('svg onload=x');
  });

  it('the bot trap sends what a bot typed into the hidden field', () => {
    expect(botTrap()).toBe('');
    const el = document.createElement('input');
    el.className = 'hp'; el.name = 'website'; el.value = 'spam.example';
    document.body.appendChild(el);
    expect(botTrap()).toBe('spam.example');
    el.remove();
  });
});
