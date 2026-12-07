import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { DOOR_COLORS } from '../../../domain/catalog/product';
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
  }
  protected hex(id: string): string { return DOOR_COLORS.find((c) => c.id === id)?.hex ?? id; }
  protected apply(a: Alternative): void {
    if (a.kind === 'model' && a.model) void this.router.navigate(['/doors', this.products.byId(a.model.id)?.slug ?? a.model.id], { queryParams: { color: a.color } });
    else if (a.color) this.picked.set(a.color);
  }
}
