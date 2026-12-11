import { TestBed } from '@angular/core/testing';
import { DOCUMENT } from '@angular/common';
import { Seo } from './seo.service';

describe('Seo', () => {
  let seo: Seo;
  let doc: Document;
  beforeEach(() => {
    seo = TestBed.inject(Seo);
    doc = TestBed.inject(DOCUMENT);
    doc.head.querySelectorAll('link[rel="canonical"], #seo-jsonld, meta[name="description"]').forEach((e) => e.remove());
  });
  const base = { title: 'عنوان', description: 'وصف', path: '/doors' };

  it('sets title, description and canonical (query/hash dropped)', () => {
    seo.set({ ...base, path: '/doors/x?color=oak#top' });
    expect(doc.title).toBe('عنوان');
    expect(doc.querySelector('meta[name="description"]')?.getAttribute('content')).toBe('وصف');
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://rawaqkw.com/doors/x');
    expect(doc.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe('https://rawaqkw.com/og/og-default.jpg');
  });

  it('does not duplicate tags on repeated set()', () => {
    seo.set(base);
    seo.set({ ...base, title: 'two' });
    expect(doc.querySelectorAll('meta[name="description"]').length).toBe(1);
    expect(doc.querySelectorAll('meta[property="og:title"]').length).toBe(1);
    expect(doc.querySelectorAll('link[rel="canonical"]').length).toBe(1);
  });

  it('escapes < in JSON-LD so it cannot close the script tag', () => {
    seo.set({ ...base, jsonLd: [{ '@type': 'Thing', name: '</script><b>' }] });
    const txt = doc.getElementById('seo-jsonld')!.textContent!;
    expect(txt).not.toContain('<');
    expect(JSON.parse(txt)['@graph'][0].name).toBe('</script><b>');
    seo.set(base);
    expect(doc.getElementById('seo-jsonld')).toBeNull();
  });

  it('noindex removes the canonical', () => {
    seo.set(base);
    seo.noindex('x');
    expect(doc.querySelector('link[rel="canonical"]')).toBeNull();
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, nofollow');
  });

  it('truncates long descriptions on a word boundary', () => {
    seo.set({ ...base, description: 'كلمة '.repeat(80) });
    const c = doc.querySelector('meta[name="description"]')!.getAttribute('content')!;
    expect(c.length).toBeLessThanOrEqual(160);
    expect(c.endsWith('…')).toBe(true);
  });
});
