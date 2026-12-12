import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { nextRequest } from '../../../data/http/testing';
import { Testimonials } from './testimonials';

const setup = () => {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  return { ctrl: TestBed.inject(HttpTestingController), fixture: TestBed.createComponent(Testimonials) };
};

/** the client resolves on later microtasks and timers: let them run, then render */
const settle = async (): Promise<void> => { await new Promise((r) => setTimeout(r, 0)); await new Promise((r) => setTimeout(r, 0)); };
describe('Testimonials', () => {
  it('draws one card per approved review with the stars, the words, the short name and the city, and no average', async () => {
    const { ctrl, fixture } = setup();
    fixture.detectChanges();
    const req = await nextRequest(ctrl, (r) => r.method === 'GET' && r.url.endsWith('/public/reviews'));
    expect(req.request.params.get('limit')).toBe('6');
    req.flush([
      { displayName: 'هدى', rating: 5, comment: 'ممتاز جداً', city: 'حولي', family: 'pvc', submittedOn: '2026-12-11' },
      { displayName: 'سامي', rating: 4, comment: null, city: null, family: null, submittedOn: '2026-12-10' },
    ]);
    await settle();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('li.card-s').length).toBe(2);
    expect(el.textContent).toContain('هدى');
    expect(el.textContent).toContain('ممتاز جداً');
    expect(el.textContent).toContain('حولي');
    expect(el.querySelectorAll('blockquote').length).toBe(1);
    expect(el.textContent).not.toMatch(/متوسط|average/i);
  });

  it('draws nothing when there is no published review, and nothing when the API fails', async () => {
    const empty = setup();
    empty.fixture.detectChanges();
    (await nextRequest(empty.ctrl, (r) => r.url.endsWith('/public/reviews'))).flush([]);
    await settle();
    empty.fixture.detectChanges();
    expect((empty.fixture.nativeElement as HTMLElement).querySelector('section')).toBeNull();

    TestBed.resetTestingModule();
    const failed = setup();
    failed.fixture.detectChanges();
    (await nextRequest(failed.ctrl, (r) => r.url.endsWith('/public/reviews'))).flush({}, { status: 500, statusText: 'x' });
    await settle();
    failed.fixture.detectChanges();
    expect((failed.fixture.nativeElement as HTMLElement).querySelector('section')).toBeNull();
  });
});
