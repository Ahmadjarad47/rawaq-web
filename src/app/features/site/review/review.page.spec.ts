import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { nextRequest } from '../../../data/http/testing';
import ReviewPage from './review.page';

const TOKEN = 'a'.repeat(32);
const open = { state: 'open', companyName: 'رواق', companyNameEn: 'Rawaq', doorCount: 2, installedOn: '2026-12-10', rating: null, googleReviewUrl: null };

async function mount(page: object | { status: number }) {
  TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
  const ctrl = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(ReviewPage);
  (fixture.componentRef as ComponentRef<ReviewPage>).setInput('token', TOKEN);
  fixture.detectChanges();
  const req = await nextRequest(ctrl, (r) => r.method === 'GET' && r.url.endsWith('/public/reviews/' + TOKEN));
  if ('status' in page) req.flush({}, { status: page.status, statusText: 'x' }); else req.flush(page);
  await settle();
  fixture.detectChanges();
  return { ctrl, fixture, el: fixture.nativeElement as HTMLElement };
}
/** the client resolves on later microtasks and timers: let them run, then render */
const settle = async (): Promise<void> => { await new Promise((r) => setTimeout(r, 0)); await new Promise((r) => setTimeout(r, 0)); };
const click = (el: Element | null) => (el as HTMLElement).click();

describe('ReviewPage', () => {
  it('shows five big stars and no comment, name or consent until a star is chosen, and the consent is never ticked', async () => {
    const { fixture, el } = await mount(open);
    expect(el.querySelectorAll('button.star').length).toBe(5);
    expect(el.querySelector('textarea')).toBeNull();
    click(el.querySelectorAll('button.star')[3]);
    fixture.detectChanges();
    expect(el.querySelector('textarea')).not.toBeNull();
    const consent = el.querySelector('.consent input') as HTMLInputElement;
    expect(consent.checked).toBe(false);
  });

  it('refuses to send without a star, then posts the review with the empty bot trap and thanks with the Google button for a 5-star and a 1-star review alike', async () => {
    for (const stars of [5, 1]) {
      TestBed.resetTestingModule();
      const { ctrl, fixture, el } = await mount(open);
      click(el.querySelector('button[type=submit]'));
      fixture.detectChanges();
      expect(el.textContent).toContain('اختر عدد النجوم أولاً');
      click(el.querySelectorAll('button.star')[stars - 1]);
      fixture.detectChanges();
      click(el.querySelector('button[type=submit]'));
      const post = await nextRequest(ctrl, (r) => r.method === 'POST' && r.url.endsWith('/public/reviews/' + TOKEN));
      expect(post.request.body).toEqual({ rating: stars, comment: null, displayName: null, consentPublish: false, website: '' });
      post.flush({ googleReviewUrl: 'https://g.page/r/x' });
      await settle();
      fixture.detectChanges();
      const link = el.querySelector('a.google') as HTMLAnchorElement;
      expect(link.getAttribute('href')).toBe('https://g.page/r/x');
      expect(el.textContent?.includes('رح نتواصل معك')).toBe(stars <= 2);
    }
  });

  it('says nothing about Google when the settings have no link', async () => {
    const { ctrl, fixture, el } = await mount(open);
    click(el.querySelectorAll('button.star')[4]);
    fixture.detectChanges();
    click(el.querySelector('button[type=submit]'));
    (await nextRequest(ctrl, (r) => r.method === 'POST')).flush({ googleReviewUrl: null });
    await settle();
    fixture.detectChanges();
    expect(el.querySelector('a.google')).toBeNull();
    expect(el.textContent).toContain('شكراً لك');
  });

  it('shows the thanks page for a link that was already used, the expired page, and not found for an unknown or unsent link', async () => {
    const used = await mount({ ...open, state: 'submitted', rating: 4, googleReviewUrl: 'https://g.page/r/x' });
    expect(used.el.querySelector('a.google')).not.toBeNull();
    TestBed.resetTestingModule();
    const late = await mount({ ...open, state: 'expired' });
    expect(late.el.textContent).toContain('انتهت صلاحية رابط التقييم');
    expect(late.el.querySelector('form')).toBeNull();
    TestBed.resetTestingModule();
    const none = await mount({ status: 404 });
    expect(none.el.textContent).toContain('هذا الرابط غير صالح');
  });
});
