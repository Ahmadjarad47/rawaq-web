import { I18n } from '../../../core/i18n/i18n.service';
import { Product } from '../../../domain/catalog/product';
import { contactInfo } from '../site.data';

const BRAND = 'رواق الكويت';
const org = (site: string) => ({ '@id': `${site}/#organization` });

export const organization = (site: string, contact = contactInfo()) => ({
  '@type': 'Organization',
  '@id': `${site}/#organization`,
  name: BRAND,
  alternateName: ['Rawaq Kuwait', 'رواق الكويت لأعمال النجارة'],
  url: `${site}/`,
  logo: `${site}/logo.jpg`,
  email: contact.email,
  telephone: contact.phone,
  address: { '@type': 'PostalAddress', addressCountry: 'KW' },
  areaServed: { '@type': 'Country', name: 'Kuwait' },
  contactPoint: {
    '@type': 'ContactPoint', contactType: 'sales', telephone: contact.phone, email: contact.email, areaServed: 'KW', availableLanguage: ['ar', 'en'],
  },
});

export const website = (site: string) => ({
  '@type': 'WebSite', '@id': `${site}/#website`, url: `${site}/`, name: BRAND, inLanguage: 'ar', publisher: org(site),
});

export const breadcrumbs = (site: string, items: { name: string; path: string }[]) => ({
  '@type': 'BreadcrumbList',
  itemListElement: items.map((it, i) => ({
    '@type': 'ListItem', position: i + 1, name: it.name, item: `${site}/${it.path.replace(/^\/+/, '')}`,
  })),
});

export const faqPage = (qa: { q: string; a: string }[]) => ({
  '@type': 'FAQPage',
  mainEntity: qa.map((x) => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: x.a } })),
});

export const itemList = (site: string, products: Product[], i18n?: I18n) => ({
  '@type': 'ItemList',
  itemListElement: products.map((p, i) => ({
    '@type': 'ListItem', position: i + 1, url: `${site}/doors/${p.slug ?? p.id}`, name: i18n ? i18n.pick(p.name, p.nameEn) : p.name,
  })),
});

export const product = (site: string, p: Product, i18n: I18n, image: string, description?: string) => ({
  '@type': 'Product',
  name: i18n.pick(p.name, p.nameEn),
  description: description ?? p.description ?? i18n.pick(p.name, p.nameEn),
  image: [image],
  sku: p.id,
  brand: { '@type': 'Brand', name: BRAND },
  manufacturer: org(site),
  material: i18n.t('type.' + p.type),
  color: p.colors.map((c) => i18n.t('color.' + c)),
  width: { '@type': 'QuantitativeValue', value: p.width, unitCode: 'CMT' },
  height: { '@type': 'QuantitativeValue', value: p.height, unitCode: 'CMT' },
  offers: {
    '@type': 'Offer',
    url: `${site}/doors/${p.slug ?? p.id}`,
    price: p.price.toFixed(3),
    priceCurrency: 'KWD',
    availability: 'https://schema.org/InStock',
    itemCondition: 'https://schema.org/NewCondition',
    seller: org(site),
  },
});
