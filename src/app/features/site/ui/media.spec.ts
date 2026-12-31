import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { PHOTOS, SitePhoto, applySiteContent, siteProjects, DEFAULT_PROJECTS } from '../site.data';
import { Media, photoSrcset } from './media';

const photo = (id: string, width = 1600, height = 1200): SitePhoto => ({ id, width, height, src: { '480': `/${id}/480`, '960': `/${id}/960`, '1600': `/${id}/1600`, jpg: `/${id}/jpg` } });
const render = (key: string) => {
  const f = TestBed.createComponent(Media);
  f.componentRef.setInput('key', key);
  f.detectChanges();
  const el = f.nativeElement as HTMLElement;
  return { f, el, img: () => el.querySelector('img') };
};

describe('app-media with uploaded photos', () => {
  afterEach(() => applySiteContent({ photos: {}, projects: [...DEFAULT_PROJECTS] }));

  it('shows the uploaded photo of its place, keeps the frame, and goes back to the built-in picture without one', () => {
    const { f, el, img } = render('hero-2');
    const ratio = el.style.aspectRatio;
    expect(img()?.getAttribute('src')).toBe('renders/hero/hero-2.webp');
    applySiteContent({ photos: { 'home-hero': photo('a') } });
    f.detectChanges();
    expect(img()?.getAttribute('src')).toBe('/a/jpg');
    expect(el.style.aspectRatio).toBe(ratio);
    applySiteContent({ photos: {} });
    f.detectChanges();
    expect(Object.keys(PHOTOS)).toEqual([]);
    expect(img()?.getAttribute('src')).toBe('renders/hero/hero-2.webp');
  });

  it('recovers when a photo that failed to load is replaced, and stays visible when the same one is published again', () => {
    applySiteContent({ photos: { 'family-glass': photo('old') } });
    const { f, el, img } = render('family-glass');
    img()!.dispatchEvent(new Event('error'));
    f.detectChanges();
    expect(img()).toBeNull();
    applySiteContent({ photos: { 'family-glass': photo('new') } });
    f.detectChanges();
    img()!.dispatchEvent(new Event('load'));
    f.detectChanges();
    expect(el.classList.contains('loaded')).toBe(true);
    applySiteContent({ photos: { 'family-glass': photo('new') } });
    f.detectChanges();
    expect(el.classList.contains('loaded')).toBe(true);
  });

  it('gives the real width of each variant (they are scaled by the longest side, never up)', () => {
    expect(photoSrcset(photo('p', 1200, 1600))).toBe('/p/480 360w, /p/960 720w, /p/1600 1200w');
    expect(photoSrcset(photo('s', 1000, 800))).toBe('/s/480 480w, /s/960 960w, /s/1600 1000w');
  });

  it('hides a project whose album is empty; the demo projects (no album at all) stay', () => {
    const [a, b, c] = DEFAULT_PROJECTS;
    applySiteContent({ projects: [{ ...a, photos: [] }, { ...b, photos: [photo('x')] }, c, { ...c, id: 'off', active: false }] });
    expect(siteProjects().map((p) => p.id)).toEqual([b.id, c.id]);
  });
});
