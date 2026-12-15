import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { ProductMediaSet, PublicModel, PublicPhoto } from '../../../domain/catalog/media';
import { DoorGallery, doorStage } from './door-gallery';

const photo = (id: string, color: string | null): PublicPhoto => ({
  id, color, alt: { ar: 'باب ' + id, en: 'Door ' + id }, width: 1200, height: 1600,
  src: { '480': `/m/${id}/480.webp`, '960': `/m/${id}/960.webp`, '1600': `/m/${id}/1600.webp`, jpg: `/m/${id}/1600.jpg` },
});
const model: PublicModel = { src: '/m/glb/model.glb', size: 1000, tintMaterial: 'Leaf' };
const set = (photos: PublicPhoto[], m: PublicModel | null = null): ProductMediaSet =>
  ({ cover: photos[0] ?? null, photos, model: m, hasModel: m !== null, photoCount: photos.length });

const mount = (photos: PublicPhoto[], lang: 'ar' | 'en' = 'ar') => {
  const fixture = TestBed.createComponent(DoorGallery);
  fixture.componentRef.setInput('photos', photos);
  fixture.componentRef.setInput('lang', lang);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  document.body.appendChild(el);
  return { fixture, el };
};
const mainImg = (el: HTMLElement) => el.querySelector<HTMLImageElement>('picture img')!;
const thumbs = (el: HTMLElement) => Array.from(el.querySelectorAll<HTMLButtonElement>('.thumbs button'));
const key = (el: HTMLElement, k: string): void => { el.querySelector('.thumbs')!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); };

describe('DoorGallery', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('shows the photo as a picture: WebP in three widths with sizes, then the JPEG with its width, height, alt text and loading', () => {
    const { el } = mount([photo('a', null), photo('b', 'oak')]);
    const source = el.querySelector('picture source')!;
    expect(source.getAttribute('type')).toBe('image/webp');
    expect(source.getAttribute('srcset')).toBe('/m/a/480.webp 480w, /m/a/960.webp 960w, /m/a/1600.webp 1600w');
    expect(source.getAttribute('sizes')).toBeTruthy();
    const img = mainImg(el);
    expect(img.getAttribute('src')).toBe('/m/a/1600.jpg');
    expect(img.getAttribute('width')).toBe('1200');
    expect(img.getAttribute('height')).toBe('1600');
    expect(img.getAttribute('alt')).toBe('باب a');
    expect(img.getAttribute('loading')).toBeTruthy();
  });

  it('takes the alt text in the page language', () => {
    const { el } = mount([photo('a', null)], 'en');
    expect(mainImg(el).getAttribute('alt')).toBe('Door a');
  });

  it('has one thumbnail button per photo; clicking one shows it and marks it current', () => {
    const { fixture, el } = mount([photo('a', null), photo('b', null), photo('c', null)]);
    expect(thumbs(el).length).toBe(3);
    expect(thumbs(el).every((b) => b.type === 'button')).toBe(true);
    thumbs(el)[2].click();
    fixture.detectChanges();
    expect(mainImg(el).getAttribute('src')).toBe('/m/c/1600.jpg');
    expect(thumbs(el).map((b) => b.getAttribute('aria-current'))).toEqual([null, null, 'true']);
    expect(thumbs(el).map((b) => b.tabIndex)).toEqual([-1, -1, 0]);
  });

  it('moves the selection with the arrow keys in the reading direction, wraps at the ends, and Home / End jump; the focus follows', () => {
    const rtl = mount([photo('a', null), photo('b', null), photo('c', null)], 'ar');
    key(rtl.el, 'ArrowLeft'); rtl.fixture.detectChanges();
    expect(mainImg(rtl.el).getAttribute('src')).toBe('/m/b/1600.jpg');
    expect(document.activeElement).toBe(thumbs(rtl.el)[1]);
    key(rtl.el, 'ArrowRight'); key(rtl.el, 'ArrowRight'); rtl.fixture.detectChanges();
    expect(mainImg(rtl.el).getAttribute('src')).toBe('/m/c/1600.jpg');
    key(rtl.el, 'Home'); rtl.fixture.detectChanges();
    expect(mainImg(rtl.el).getAttribute('src')).toBe('/m/a/1600.jpg');
    key(rtl.el, 'End'); rtl.fixture.detectChanges();
    expect(mainImg(rtl.el).getAttribute('src')).toBe('/m/c/1600.jpg');

    const ltr = mount([photo('a', null), photo('b', null), photo('c', null)], 'en');
    key(ltr.el, 'ArrowRight'); ltr.fixture.detectChanges();
    expect(mainImg(ltr.el).getAttribute('src')).toBe('/m/b/1600.jpg');
    key(ltr.el, 'ArrowLeft'); key(ltr.el, 'ArrowLeft'); ltr.fixture.detectChanges();
    expect(mainImg(ltr.el).getAttribute('src')).toBe('/m/c/1600.jpg');
  });

  it('shows no thumbnail strip for a single photo', () => {
    const { el } = mount([photo('a', null)]);
    expect(el.querySelector('.thumbs')).toBeNull();
    expect(mainImg(el)).toBeTruthy();
  });

  it('starts again from the first photo when the photos change (another colour was chosen)', () => {
    const { fixture, el } = mount([photo('a', null), photo('b', null)]);
    thumbs(el)[1].click(); fixture.detectChanges();
    fixture.componentRef.setInput('photos', [photo('w1', 'walnut'), photo('a', null)]);
    fixture.detectChanges();
    expect(mainImg(el).getAttribute('src')).toBe('/m/w1/1600.jpg');
  });
});

describe('doorStage', () => {
  it('is the gallery when the colour has photos of its own', () => {
    expect(doorStage(set([photo('w1', 'walnut'), photo('o1', 'oak')]), 'walnut')).toBe('gallery');
  });

  it('is the gallery when the colour has none of its own but there are colourless photos', () => {
    expect(doorStage(set([photo('o1', 'oak'), photo('p1', null)]), 'walnut')).toBe('gallery');
  });

  it('is the viewer when the colour has no photos and none are colourless, with or without a model', () => {
    expect(doorStage(set([photo('o1', 'oak')]), 'walnut')).toBe('viewer');
    expect(doorStage(set([photo('o1', 'oak')], model), 'walnut')).toBe('viewer');
    expect(doorStage(set([], model), 'walnut')).toBe('viewer');
  });

  it('is the viewer without media (mock data, an older API)', () => {
    expect(doorStage(undefined, 'walnut')).toBe('viewer');
  });
});
