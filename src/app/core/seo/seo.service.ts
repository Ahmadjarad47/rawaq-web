import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { I18n } from '../i18n/i18n.service';
import { SITE_URL } from './site-url';

export interface SeoData {
  title: string;
  description: string;
  /** site-relative path ('' = home); query/hash are dropped from the canonical */
  path: string;
  image?: string;
  imageAlt?: string;
  imageW?: number;
  imageH?: number;
  type?: 'website' | 'product';
  noindex?: boolean;
  jsonLd?: object[];
}

export const DEFAULT_OG_IMAGE = { path: 'og/og-default.jpg', w: 1200, h: 630 } as const;
const LD_ID = 'seo-jsonld';

const truncate = (s: string, max = 160): string => {
  const t = s.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const sp = cut.lastIndexOf(' ');
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,.;:،–—-]+$/, '') + '…';
};

/** Per-page head tags (title, description, canonical, Open Graph, Twitter, JSON-LD). Works in prerender and in the browser. */
@Injectable({ providedIn: 'root' })
export class Seo {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly doc = inject(DOCUMENT);
  private readonly i18n = inject(I18n);
  private readonly site = inject(SITE_URL);

  /** absolute URL of a site path ('' → origin + '/') */
  abs(path: string): string {
    if (/^https?:\/\//i.test(path)) return path;
    return this.site.replace(/\/+$/, '') + '/' + path.replace(/^\/+/, '');
  }

  set(d: SeoData): void {
    const description = truncate(d.description);
    const url = this.abs(d.path.split(/[?#]/)[0]);
    const img = d.image ? this.abs(d.image) : this.abs(DEFAULT_OG_IMAGE.path);
    const w = d.image ? d.imageW : DEFAULT_OG_IMAGE.w;
    const h = d.image ? d.imageH : DEFAULT_OG_IMAGE.h;
    const alt = d.imageAlt ?? (d.image ? undefined : d.title);

    this.title.setTitle(d.title);
    this.name('description', description);
    this.name('robots', d.noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large');
    this.canonical(url);

    this.prop('og:title', d.title);
    this.prop('og:description', description);
    this.prop('og:url', url);
    this.prop('og:type', d.type ?? 'website');
    this.prop('og:site_name', this.i18n.t('brand.name'));
    this.prop('og:locale', this.i18n.lang() === 'ar' ? 'ar_KW' : 'en_GB');
    this.prop('og:image', img);
    this.optProp('og:image:width', w?.toString());
    this.optProp('og:image:height', h?.toString());
    this.optProp('og:image:alt', alt);

    this.name('twitter:card', 'summary_large_image');
    this.name('twitter:title', d.title);
    this.name('twitter:description', description);
    this.name('twitter:image', img);

    this.ld(d.jsonLd);
  }

  /** private pages (admin, unknown model): no canonical, no structured data */
  noindex(title?: string): void {
    // without a title of its own a private page shows just the brand, never the previous public page's SEO title
    this.title.setTitle(title ?? this.i18n.t('brand.name'));
    this.name('robots', 'noindex, nofollow');
    this.doc.head.querySelector('link[rel="canonical"]')?.remove();
    this.ld(undefined);
  }

  private name(n: string, content: string): void { this.meta.updateTag({ name: n, content }, `name="${n}"`); }
  private prop(p: string, content: string): void { this.meta.updateTag({ property: p, content }, `property="${p}"`); }
  private optProp(p: string, content?: string): void {
    if (content) this.prop(p, content); else this.meta.removeTag(`property="${p}"`);
  }

  private canonical(href: string): void {
    let el = this.doc.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!el) { el = this.doc.createElement('link'); el.setAttribute('rel', 'canonical'); this.doc.head.appendChild(el); }
    el.setAttribute('href', href);
  }

  private ld(graph: object[] | undefined): void {
    let el = this.doc.getElementById(LD_ID);
    if (!graph?.length) { el?.remove(); return; }
    if (!el) {
      el = this.doc.createElement('script');
      el.setAttribute('type', 'application/ld+json');
      el.id = LD_ID;
      this.doc.head.appendChild(el);
    }
    el.textContent = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
  }
}
