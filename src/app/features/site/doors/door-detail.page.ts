import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { Seo } from '../../../core/seo/seo.service';
import { SITE_URL } from '../../../core/seo/site-url';
import { breadcrumbs, product } from '../seo/site-schema';
import { ProductMediaSet, photosForColor } from '../../../domain/catalog/media';
import { DOOR_COLORS, DOOR_FAMILIES, Product } from '../../../domain/catalog/product';
import { PRODUCTS } from '../../../data/ports/tokens';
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
import { DoorWall, WALL_COLORS } from '../ui/door-wall';
import { PreviewKind, PreviewSwitch, previewKinds, resolveView } from '../ui/preview-switch';
import { DoorGallery, doorStage } from './door-gallery';

/** a list row carries only the cover: until the detail arrives it is the one photo known (what the prerendered page shows) */
const withCover = (m: ProductMediaSet | undefined): ProductMediaSet | undefined => (m && !m.photos.length && m.cover ? { ...m, photos: [m.cover] } : m);
/** the list says there is something to read (a cover, other photos or a model) */
const hasMedia = (m: ProductMediaSet | undefined): boolean => !!m && (!!m.cover || m.hasModel || m.photoCount > 0);

@Component({
  selector: 'app-door-detail-page',
  imports: [RouterLink, TPipe, KwdPipe, FDatePipe, DoorViewer, DoorWall, PreviewSwitch, DoorGallery, EtaPanel, SiteIcon, Reveal],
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
  private readonly repo = inject(PRODUCTS);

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
  /** the product as its own read answers it (every photo, the model): read in the browser after load; the prerender keeps the list's cover */
  private readonly detail = signal<Product | undefined>(undefined);
  private detailOf?: string;
  /** the detail's media once it is here, else the list's summary with its cover */
  protected readonly media = computed(() => {
    const p = this.product(), d = this.detail();
    return p && d?.id === p.id ? d.media : withCover(p?.media);
  });
  /** the photos of the selected colour, then the colourless ones */
  protected readonly photos = computed(() => photosForColor(this.media(), this.selected()));
  /** the uploaded GLB, tinted with the selected colour by the viewer; null = the generated door */
  protected readonly model = computed(() => this.media()?.model ?? null);
  /** the selected colour has photos to show */
  protected readonly hasPhotos = computed(() => doorStage(this.media(), this.selected()) === 'gallery');
  /** photos first when there are any, else the door on a wall; 3D (three.js) only on request */
  protected readonly kinds = computed(() => previewKinds(this.hasPhotos()));
  private readonly pickedView = signal<PreviewKind | null>(null);
  protected readonly view = computed(() => resolveView(this.pickedView(), this.kinds()));
  protected readonly wallPaint = signal(WALL_COLORS[0].id);
  protected setView(k: PreviewKind): void { this.pickedView.set(k); }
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
    const browser = isPlatformBrowser(inject(PLATFORM_ID));
    // the delivery estimate depends on live stock/orders: client only (never baked into the prerendered HTML)
    if (browser) void this.eta.load();
    effect(() => { this.id(); this.picked.set(null); this.pickedView.set(null); });
    // the photos per colour and the model: the product's own read, once per door, in the browser only (spec 28 section 11); a failure keeps the cover
    effect(() => {
      const p = this.product();
      if (!browser || !p || !hasMedia(p.media) || this.detailOf === p.id) return;
      this.detailOf = p.id;
      void this.repo.get(p.id).then((d) => { if (d) this.detail.set(d); }, () => undefined);
    });
    effect(() => {
      if (!this.products.loaded()) return;
      const p = this.product();
      const t = (k: string, v?: Record<string, string | number>) => this.i18n.t(k, v);
      if (!p) { this.seo.noindex(t('seo.door.notfound')); return; }
      const name = this.i18n.pick(p.name, p.nameEn);
      const path = '/doors/' + (p.slug ?? p.id);
      const hasArt = (DOOR_FAMILIES as readonly string[]).includes(p.family);
      // the share image: the cover at its fixed address (R12b: the prerendered page keeps a working image when the cover changes later), else the family render
      const cover = p.media?.cover;
      const share = cover && p.slug
        ? { image: this.seo.abs('/api/v1/public/products/' + p.slug + '/cover.jpg'), imageAlt: this.i18n.pick(cover.alt.ar, cover.alt.en), imageW: cover.width, imageH: cover.height }
        : hasArt ? { image: `renders/family/${p.family}.webp`, imageAlt: name, imageW: 900, imageH: 1500 } : undefined;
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
        ...share,
        jsonLd: [
          breadcrumbs(this.site, [{ name: t('site.nav.home'), path: '' }, { name: t('site.nav.doors'), path: 'doors' }, { name, path }]),
          product(this.site, p, this.i18n, this.seo.abs(share?.image ?? 'og/og-default.jpg'), description),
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
