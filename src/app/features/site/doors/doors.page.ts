import { ChangeDetectionStrategy, Component, ElementRef, Injector, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { Seo } from '../../../core/seo/seo.service';
import { SITE_URL } from '../../../core/seo/site-url';
import { breadcrumbs, itemList } from '../seo/site-schema';
import { PublicPhoto } from '../../../domain/catalog/media';
import { DOOR_COLORS, DOOR_TYPES, DoorType, FAMILY_IDS, FamilyId as DoorFamily } from '../../../domain/catalog/product';
import { Motion, Reveal, RevealGroup, morphList } from '../../../shared/motion';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { KwdPipe } from '../../../shared/pipes/kwd.pipe';
import { ProductsFacade } from '../../admin/catalog/products.facade';
import { DoorArt } from '../ui/door-art';

@Component({
  selector: 'app-doors-page',
  imports: [RouterLink, TPipe, KwdPipe, DoorArt, Reveal, RevealGroup],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './doors.page.html',
  styleUrl: './doors.page.scss',
})
export default class DoorsPage {
  protected readonly i18n = inject(I18n);
  private readonly products = inject(ProductsFacade);
  private readonly seo = inject(Seo);
  private readonly site = inject(SITE_URL);
  private readonly injector = inject(Injector);
  private readonly motion = inject(Motion);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** with View Transitions the cards glide on filter changes; otherwise new cards are staggered in */
  protected readonly canVt = this.motion.supportsViewTransition;
  /** bound from ?type= & ?family= */
  readonly type = input<string>();
  readonly family = input<string>();

  protected readonly typeSel = signal<'all' | DoorType>('all');
  protected readonly famSel = signal<'all' | DoorFamily>('all');
  protected readonly families = FAMILY_IDS;
  protected readonly types: DoorType[] = DOOR_TYPES;
  protected readonly list = computed(() =>
    this.products.items().filter((p) => p.active && (this.typeSel() === 'all' || p.type === this.typeSel()) && (this.famSel() === 'all' || p.family === this.famSel())));

  constructor() {
    void this.products.load();
    effect(() => {
      const t = (k: string) => this.i18n.t(k);
      const active = this.products.items().filter((p) => p.active);
      this.seo.set({
        title: t('seo.doors.title'), description: t('seo.doors.desc'), path: '/doors',
        jsonLd: [breadcrumbs(this.site, [{ name: t('site.nav.home'), path: '' }, { name: t('site.nav.doors'), path: 'doors' }]), ...(active.length ? [itemList(this.site, active, this.i18n)] : [])],
      });
    });
    effect(() => {
      const t = this.type(), f = this.family();
      if (t && DOOR_TYPES.includes(t)) this.typeSel.set(t);
      if (f && FAMILY_IDS.includes(f)) this.famSel.set(f as DoorFamily);
    });
  }
  protected readonly filtered = computed(() => this.typeSel() !== 'all' || this.famSel() !== 'all');
  protected reset(): void { if (this.filtered()) this.morph(() => { this.typeSel.set('all'); this.famSel.set('all'); }); }
  protected setType(v: 'all' | DoorType): void { if (this.typeSel() !== v) this.morph(() => this.typeSel.set(v)); }
  protected setFam(v: 'all' | DoorFamily): void { if (this.famSel() !== v) this.morph(() => this.famSel.set(v)); }
  private morph(update: () => void): void { morphList(this.host.nativeElement, '.model', update, this.injector, this.motion.reduced()); }
  protected hex(id: string): string { return DOOR_COLORS.find((c) => c.id === id)?.hex ?? id; }
  /** a card is a grid cell of at least 230px (two columns on phones): the 480 and 960 WebP cover it */
  protected readonly coverSizes = '(max-width: 640px) 50vw, 340px';
  protected coverSrcset(c: PublicPhoto): string { return `${c.src['480']} 480w, ${c.src['960']} 960w`; }
}
