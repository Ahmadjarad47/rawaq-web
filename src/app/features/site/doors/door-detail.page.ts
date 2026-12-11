import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { Seo } from '../../../core/seo/seo.service';
import { SITE_URL } from '../../../core/seo/site-url';
import { breadcrumbs, product } from '../seo/site-schema';
import { DOOR_COLORS, DOOR_FAMILIES } from '../../../domain/catalog/product';
import { Alternative } from '../../../domain/planning/eta-engine';
import { EtaPanel } from '../../ai/eta-panel';
import { EtaService } from '../../ai/eta.service';
import { ProductsFacade } from '../../admin/catalog/products.facade';
import { Reveal } from '../../../shared/motion';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { FDatePipe, KwdPipe } from '../../../shared/pipes/kwd.pipe';
import { DoorViewer } from '../../../shared/three/door-viewer';
import { DoorSpec, specFromProduct } from '../../../shared/three/door-spec';
import { SiteIcon } from '../ui/site-icon';

@Component({
  selector: 'app-door-detail-page',
  imports: [RouterLink, TPipe, KwdPipe, FDatePipe, DoorViewer, EtaPanel, SiteIcon, Reveal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './door-detail.page.html',
  styleUrl: './door-detail.page.scss',
})
export default class DoorDetailPage {
  protected readonly i18n = inject(I18n);
  private readonly products = inject(ProductsFacade);
  private readonly eta = inject(EtaService);
  private readonly seo = inject(Seo);
  private readonly site = inject(SITE_URL);
  private readonly router = inject(Router);

  /** route param :id and optional ?color= */
  readonly id = input<string>();
  readonly color = input<string>();

  protected readonly picked = signal<string | null>(null);
  protected readonly product = computed(() => (this.products.loaded() ? this.products.bySlugOrId(this.id()) : undefined));
  protected readonly loaded = this.products.loaded;
  protected readonly selected = computed(() => {
    const p = this.product();
    const c = this.picked() ?? this.color();
    return p ? (c && p.colors.includes(c as never) ? c : p.colors[0]) : '';
  });
  /** 3D door for the selected colour (one WebGL context on this page) */
  protected readonly spec = computed<DoorSpec | null>(() => {
    const p = this.product();
    return p ? specFromProduct(p, { colorId: this.selected() }) : null;
  });
  protected readonly request = computed(() => {
    const p = this.product();
    return p ? this.eta.requestFor(p, this.selected()) : null;
  });
  protected readonly options = computed(() => this.eta.optionsFor(this.product()));
  protected readonly result = computed(() => {
    const r = this.request();
    return r && this.eta.ready() ? this.eta.estimate(r) : null;
  });

  constructor() {
    void this.products.load();
    // the delivery estimate depends on live stock/orders: client only (never baked into the prerendered HTML)
    if (isPlatformBrowser(inject(PLATFORM_ID))) void this.eta.load();
    effect(() => { this.id(); this.picked.set(null); });
    effect(() => {
      if (!this.products.loaded()) return;
      const p = this.product();
      const t = (k: string, v?: Record<string, string | number>) => this.i18n.t(k, v);
      if (!p) { this.seo.noindex(t('seo.door.notfound')); return; }
      const name = this.i18n.pick(p.name, p.nameEn);
      const path = '/doors/' + (p.slug ?? p.id);
      const hasArt = (DOOR_FAMILIES as readonly string[]).includes(p.family);
      const image = hasArt ? `renders/family/${p.family}.webp` : undefined;
      const facts = t('seo.door.desc', {
        name, family: t('family.' + p.family), material: t('type.' + p.type), w: p.width, h: p.height, price: this.i18n.number(p.price, 3), n: p.colors.length,
      });
      // the product's own text leads; a short one (a tagline) is completed with the generated facts (size, price, colours)
      // (the description is Arabic data: the English page uses the generated text only)
      const own = this.i18n.lang() === 'ar' ? p.description?.trim() : undefined;
      const description = !own ? facts : own.length >= 100 ? own : `${own.replace(/[.،]$/, '')} — ${facts}`;
      this.seo.set({
        // a name that already says the family ("باب PVC سادة") would repeat it: then the short title
        title: name.includes(t('family.' + p.family))
          ? t('seo.door.titleShort', { name })
          : t('seo.door.title', { name, family: t('family.' + p.family), type: t('type.' + p.type) }),
        description, path, type: 'product',
        ...(image ? { image, imageAlt: name, imageW: 900, imageH: 1500 } : {}),
        jsonLd: [
          breadcrumbs(this.site, [{ name: t('site.nav.home'), path: '' }, { name: t('site.nav.doors'), path: 'doors' }, { name, path }]),
          product(this.site, p, this.i18n, this.seo.abs(image ?? 'og/og-default.jpg'), description),
        ],
      });
    });
  }
  protected hex(id: string): string { return DOOR_COLORS.find((c) => c.id === id)?.hex ?? id; }
  protected apply(a: Alternative): void {
    if (a.kind === 'model' && a.model) void this.router.navigate(['/doors', this.products.byId(a.model.id)?.slug ?? a.model.id], { queryParams: { color: a.color } });
    else if (a.color) this.picked.set(a.color);
  }
}
