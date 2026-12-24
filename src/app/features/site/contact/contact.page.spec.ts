import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { Seo } from '../../../core/seo/seo.service';
import { QuotesFacade } from '../quotes.facade';
import { I18n } from '../../../core/i18n/i18n.service';
import { SITE_MESSAGES } from '../site.i18n';
import ContactPage from './contact.page';

const fill = (el: HTMLElement, sel: string, v: string) => {
  const i = el.querySelector(sel) as HTMLInputElement;
  i.value = v; i.dispatchEvent(new Event('input'));
};

describe('contact page', () => {
  it('a sent message is thanked for as a message: no order number and no tracking link', async () => {
    const create = vi.fn(async () => ({ no: 'Q-0007', trackingToken: 'a'.repeat(32) }));
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: Seo, useValue: { set: vi.fn() } }, { provide: QuotesFacade, useValue: { create } }],
    });
    const i18n = TestBed.inject(I18n);
    i18n.add(SITE_MESSAGES); i18n.lang.set('ar');
    const f = TestBed.createComponent(ContactPage);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    fill(el, '[autocomplete=name]', 'علي'); fill(el, '[type=tel]', '+965 9955 1234'); fill(el, '[type=email]', 'a@example.com'); fill(el, 'textarea', 'هل تعملون يوم السبت؟');
    el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => { f.detectChanges(); expect(el.querySelector('.done-msg')).toBeTruthy(); });

    expect(create).toHaveBeenCalledWith(expect.objectContaining({ source: 'contact', email: 'a@example.com', lines: [] }));
    const done = el.querySelector('.done-msg')!;
    expect(done.querySelector('a')).toBeNull();
    expect(done.textContent).not.toContain('Q-0007');
    expect(done.textContent).toContain('رسالتك');
  });
});
