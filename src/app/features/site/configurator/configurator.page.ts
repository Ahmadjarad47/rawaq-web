import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, PLATFORM_ID, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { Seo } from '../../../core/seo/seo.service';
import { SITE_URL } from '../../../core/seo/site-url';
import { breadcrumbs } from '../seo/site-schema';
import { DOOR_COLORS, DOOR_TYPES, DoorType, FAMILY_IDS, FamilyId as DoorFamily, Product } from '../../../domain/catalog/product';
import { Alternative } from '../../../domain/planning/eta-engine';
import {
  SIZE_LIMITS, SIZE_PRESETS, SizeError, accessoriesFor, defaultAccessories, lineTotal, resolveAccessories, scaledUnitPrice, validateSize,
} from '../../../domain/quotes/pricing';
import { Quote } from '../../../domain/quotes/quote';
import { ApiError } from '../../../data/http/api-client';
import { crmErrorText } from '../../../data/http/crm.errors';
import { CountUp, Reveal, stepDirection } from '../../../shared/motion';
import { DoorViewer } from '../../../shared/three/door-viewer';
import { DoorSpec, roughOpening, specFromProduct } from '../../../shared/three/door-spec';
import { THREE_MESSAGES } from '../../../shared/three/three.i18n';
import { FDatePipe, KwdPipe } from '../../../shared/pipes/kwd.pipe';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { ProductsFacade } from '../../admin/catalog/products.facade';
import { EtaPanel } from '../../ai/eta-panel';
import { EtaService } from '../../ai/eta.service';
import { QuotesFacade } from '../quotes.facade';
import { DoorArt } from '../ui/door-art';
import { DoorWall, WALL_COLORS } from '../ui/door-wall';
import { PreviewKind, PreviewSwitch } from '../ui/preview-switch';

const KEY = 'rawaq:cfg:v1';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const STEPS = ['type', 'model', 'size', 'color', 'acc', 'summary'] as const;

interface Draft {
  step: number; type: DoorType; family: 'all' | DoorFamily; modelId: string; w: number; h: number; color: string; acc: string[]; qty: number;
  name: string; phone: string; email: string; city: string; notes: string;
}

@Component({
  selector: 'app-configurator-page',
  imports: [RouterLink, TPipe, KwdPipe, FDatePipe, DoorArt, DoorWall, PreviewSwitch, DoorViewer, EtaPanel, CountUp, Reveal],
  // the wizard restores a sessionStorage draft before first render (a different step than the prerendered one): re-render instead of hydrating
  host: { ngSkipHydration: 'true' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './configurator.page.html',
  styleUrl: './configurator.page.scss',
})
export default class ConfiguratorPage {
  protected readonly i18n = inject(I18n);
  private readonly seo = inject(Seo);
  private readonly site = inject(SITE_URL);
  private readonly products = inject(ProductsFacade);
  private readonly quotes = inject(QuotesFacade);
  private readonly eta = inject(EtaService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** bound from ?model= & ?color= (set by the model detail page) */
  readonly model = input<string>();
  readonly color = input<string>();

  protected readonly steps = STEPS;
  protected readonly families = FAMILY_IDS;
  protected readonly presets = SIZE_PRESETS;
  protected readonly limits = SIZE_LIMITS;
  protected readonly types: DoorType[] = DOOR_TYPES;

  protected readonly step = signal(1);
  protected readonly maxStep = signal(1);
  /** direction of the last step change — drives the slide of the step pane */
  protected readonly navDir = signal<'fwd' | 'back'>('fwd');
  protected readonly progress = computed(() => (this.step() - 1) / (STEPS.length - 1));
  protected readonly type = signal<DoorType>('WPVC');
  protected readonly family = signal<'all' | DoorFamily>('all');
  protected readonly modelId = signal('');
  protected readonly w = signal(90);
  protected readonly h = signal(210);
  protected readonly colorSel = signal('');
  protected readonly acc = signal<string[]>([]);
  protected readonly qty = signal(1);
  protected readonly name = signal('');
  protected readonly phone = signal('');
  protected readonly email = signal('');
  protected readonly city = signal('');
  protected readonly notes = signal('');
  protected readonly consent = signal(false);
  protected readonly split = signal<{ now: number; later: number } | null>(null);
  protected readonly restored = signal(false);
  protected readonly submitted = signal(false);
  protected readonly sending = signal(false);
  protected readonly failed = signal(false);
  /** why the server refused the request (empty = generic "could not send") */
  protected readonly failMsg = signal('');
  protected readonly done = signal<Quote | null>(null);

  // ------------------------------------------------------------ derived
  protected readonly product = computed<Product | undefined>(() => this.products.byId(this.modelId()));
  protected readonly models = computed(() =>
    this.products.items().filter((p) => p.active && p.type === this.type() && (this.family() === 'all' || p.family === this.family())));
  protected readonly sizeErrors = computed<SizeError[]>(() => validateSize(this.w(), this.h()));
  protected readonly sizeErrorTexts = computed(() =>
    this.sizeErrors().map((e) => this.i18n.t('site.cfg.size.err.' + e, { n: e === 'minW' ? SIZE_LIMITS.minW : e === 'maxW' ? SIZE_LIMITS.maxW : e === 'minH' ? SIZE_LIMITS.minH : SIZE_LIMITS.maxH })));
  protected readonly unitPrice = computed(() => {
    const p = this.product();
    return p && !this.sizeErrors().length ? scaledUnitPrice(p.price, this.w(), this.h(), p.width, p.height) : (p?.price ?? 0);
  });
  protected readonly accList = computed(() => { const p = this.product(); return p ? accessoriesFor(p.family) : []; });
  protected readonly accResolved = computed(() => { const p = this.product(); return p ? resolveAccessories(this.acc(), p.family) : []; });
  protected readonly accPerDoor = computed(() => this.accResolved().reduce((s, a) => s + a.price, 0));
  protected readonly total = computed(() => lineTotal(this.unitPrice(), this.accResolved(), this.qty()));
  protected readonly hasHandle = computed(() => this.acc().includes('handle'));
  protected readonly hasFrame = computed(() => this.acc().includes('frame'));

  /** live 3D door: model/size/colour/accessories all flow into one spec (the viewer tweens between specs) */
  /** live technical sheet of the door being designed (mirrors the 3D annotations) */
  protected readonly specSheet = computed(() => {
    const s = this.doorSpec(); const r = roughOpening(s);
    const cm = (n: number): string => (Math.round(n * 10) / 10).toString();
    return [
      { key: 'site.cfg.spec.w', v: cm(s.widthCm), unit: true, hot: true },
      { key: 'site.cfg.spec.h', v: cm(s.heightCm), unit: true, hot: true },
      { key: 'site.cfg.spec.t', v: cm(s.thicknessCm), unit: true, hot: false },
      { key: 'site.cfg.spec.rough', v: Math.round(r.w) + ' × ' + Math.round(r.h), unit: true, hot: false },
      { key: 'site.cfg.spec.swing', v: cm(s.widthCm), unit: true, hot: false },
      { key: 'site.cfg.spec.open', v: this.i18n.t(s.opening === 'left' ? 'site.cfg.spec.left' : 'site.cfg.spec.right'), unit: false, hot: false },
    ];
  });
  protected readonly doorSpec = computed<DoorSpec>(() => {
    const p = this.product();
    if (!p) return specFromProduct({ family: 'plain', type: this.type(), colors: ['lightgrey'], width: 90, height: 210 }, { colorId: 'lightgrey' });
    return specFromProduct(p, { colorId: this.colorSel() || p.colors[0], widthCm: this.w(), heightCm: this.h(), accessories: this.acc() });
  });
  /** 'orbit' = free 3D view, 'install' = installation simulation (summary step only) */
  protected readonly viewMode = signal<'orbit' | 'install'>('orbit');
  /** 'wall' = the door drawn installed on a wall (default, no WebGL); '3d' = the three.js viewer, only on request */
  protected readonly previewKind = signal<PreviewKind>('wall');
  /** no product photos in the wizard: the wall view, then 3D on request */
  protected readonly previewKinds: readonly PreviewKind[] = ['wall', '3d'];
  /** wall paint behind the door in the wall view (kept while the customer looks at 3D) */
  protected readonly wallPaint = signal(WALL_COLORS[0].id);
  /** one door with its accessories: the instant price on the wall view */
  protected readonly doorPrice = computed(() => this.unitPrice() + this.accPerDoor());

  protected readonly etaRequest = computed(() => {
    const p = this.product();
    if (!p || !this.colorSel()) return null;
    const sp = this.split();
    return this.eta.requestFor(p, this.colorSel(), sp ? sp.now : this.qty(), { widthCm: this.w(), heightCm: this.h() });
  });
  protected readonly etaOptions = computed(() => this.eta.optionsFor(this.product()));
  protected readonly result = computed(() => {
    const r = this.etaRequest();
    return r && this.eta.ready() ? this.eta.estimate(r) : null;
  });
  /** per-colour availability + lead-time chips for step 4 */
  protected readonly colorCards = computed(() => {
    const p = this.product();
    if (!p) return [];
    const ready = this.eta.ready();
    return p.colors.map((id) => {
      const e = ready ? this.eta.estimate(this.eta.requestFor(p, id, this.qty(), { widthCm: this.w(), heightCm: this.h() })) : null;
      return { id, hex: DOOR_COLORS.find((c) => c.id === id)?.hex ?? id, ok: e?.available ?? true, days: e?.leadWorkDays ?? 0, date: e?.deliveryDate ?? '' };
    });
  });

  protected readonly errors = computed(() => ({
    name: this.name().trim() ? '' : 'site.cfg.err.name',
    phone: this.phone().replace(/\D/g, '').length >= 8 ? '' : 'site.cfg.err.phone',
    email: !this.email().trim() || EMAIL_RE.test(this.email().trim()) ? '' : 'site.cfg.err.email',
    consent: this.consent() ? '' : 'site.cfg.err.consent',
  }));
  protected readonly formValid = computed(() => Object.values(this.errors()).every((e) => !e));
  protected readonly stepValid = computed(() => {
    switch (this.step()) {
      case 2: return !!this.product();
      case 3: return !this.sizeErrors().length;
      case 4: return !!this.colorSel();
      case 5: return Number.isInteger(this.qty()) && this.qty() >= 1 && this.qty() <= 500;
      case 6: return this.formValid();
      default: return true;
    }
  });
  protected readonly canNext = computed(() => this.stepValid() && this.step() < STEPS.length);

  private paramsApplied = false;

  constructor() {
    effect(() => {
      const t = (k: string) => this.i18n.t(k);
      this.seo.set({
        title: t('seo.cfg.title'), description: t('seo.cfg.desc'), path: '/configurator',
        jsonLd: [breadcrumbs(this.site, [{ name: t('site.nav.home'), path: '' }, { name: t('site.nav.configurator'), path: 'configurator' }])],
      });
    });
    inject(I18n).add(THREE_MESSAGES);
    void this.products.load();
    if (isPlatformBrowser(inject(PLATFORM_ID))) void this.eta.load(); // live stock/orders: client only
    this.restoreDraft();
    // the installation simulation belongs to the summary step only
    effect(() => { if (this.step() !== 6) untracked(() => this.viewMode.set('orbit')); });

    // preselect from ?model= / ?color= once the catalog is loaded
    effect(() => {
      if (!this.products.loaded() || this.paramsApplied) return;
      this.paramsApplied = true;
      untracked(() => {
        const p = this.products.bySlugOrId(this.model());
        if (p) {
          this.pickModel(p);
          const c = this.color();
          if (c && (p.colors as string[]).includes(c)) this.colorSel.set(c);
          this.restored.set(false);
          this.step.set(3); this.maxStep.set(Math.max(this.maxStep(), 3));
        } else if (this.modelId() && !this.product()) {
          this.modelId.set(''); this.step.set(Math.min(this.step(), 2));
        }
      });
    });

    // persist the draft in sessionStorage
    effect(() => {
      const d: Draft = {
        step: this.step(), type: this.type(), family: this.family(), modelId: this.modelId(), w: this.w(), h: this.h(), color: this.colorSel(),
        acc: this.acc(), qty: this.qty(), name: this.name(), phone: this.phone(), email: this.email(), city: this.city(), notes: this.notes(),
      };
      if (this.done()) return;
      try { sessionStorage.setItem(KEY, JSON.stringify(d)); } catch { /* private mode */ }
    });
  }

  private restoreDraft(): void {
    try {
      const raw = sessionStorage.getItem(KEY);
      if (!raw) return;
      const d = JSON.parse(raw) as Draft;
      this.type.set(DOOR_TYPES.includes(d.type) ? d.type : (DOOR_TYPES[DOOR_TYPES.length - 1] ?? 'WPVC'));
      this.family.set(d.family ?? 'all');
      this.modelId.set(d.modelId ?? '');
      this.w.set(+d.w || 90); this.h.set(+d.h || 210);
      this.colorSel.set(d.color ?? '');
      this.acc.set(Array.isArray(d.acc) ? d.acc : []);
      this.qty.set(Math.max(1, Math.floor(+d.qty || 1)));
      this.name.set(d.name ?? ''); this.phone.set(d.phone ?? ''); this.email.set(d.email ?? ''); this.city.set(d.city ?? ''); this.notes.set(d.notes ?? '');
      const s = Math.min(6, Math.max(1, Math.floor(+d.step || 1)));
      this.step.set(s); this.maxStep.set(s);
      if (d.modelId || s > 1) this.restored.set(true);
    } catch { /* ignore corrupt draft */ }
  }

  // ------------------------------------------------------------ actions
  protected go(n: number): void { if (n >= 1 && n <= this.maxStep()) { this.navDir.set(stepDirection(this.step(), n)); this.step.set(n); this.revealStep(); } }
  protected next(): void {
    if (!this.canNext()) return;
    const n = this.step() + 1;
    this.navDir.set('fwd');
    this.step.set(n); this.maxStep.update((m) => Math.max(m, n));
    this.revealStep();
  }
  protected back(): void { if (this.step() > 1) { this.navDir.set('back'); this.step.update((s) => s - 1); this.revealStep(); } }

  /** phones: after a step change from the sticky action bar, bring the new step's heading back into view */
  private revealStep(): void {
    const main = this.host.nativeElement.querySelector<HTMLElement>('.main');
    if (!main || typeof window === 'undefined') return;
    const top = main.getBoundingClientRect().top;
    if (top < 80) {
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: window.scrollY + top - 84, behavior: reduce ? 'auto' : 'smooth' });
    }
  }

  protected setType(t: DoorType): void {
    this.type.set(t);
    const p = this.product();
    if (p && p.type !== t) { this.modelId.set(''); this.colorSel.set(''); }
    this.split.set(null);
  }
  protected pickModel(p: Product): void {
    this.modelId.set(p.id); this.type.set(p.type);
    this.w.set(p.width); this.h.set(p.height);
    if (!(p.colors as string[]).includes(this.colorSel())) this.colorSel.set(p.colors[0]);
    this.acc.set(defaultAccessories(p.family));
    this.split.set(null);
  }
  protected pickColor(id: string): void { this.colorSel.set(id); this.split.set(null); }
  protected setQty(n: number): void { this.qty.set(Math.min(500, Math.max(1, Math.floor(n) || 1))); this.split.set(null); }
  protected setNum(sig: { set(v: number): void }, ev: Event): void { sig.set(+(ev.target as HTMLInputElement).value); }
  protected setText(sig: { set(v: string): void }, ev: Event): void { sig.set((ev.target as HTMLInputElement).value); }
  protected setPreset(p: { w: number; h: number }): void { this.w.set(p.w); this.h.set(p.h); }
  protected isPreset(p: { w: number; h: number }): boolean { return this.w() === p.w && this.h() === p.h; }
  protected toggleAcc(id: string): void { this.acc.update((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id])); }

  protected apply(a: Alternative): void {
    if (a.kind === 'split') { this.split.set({ now: a.splitNow ?? 1, later: a.splitLater ?? 0 }); return; }
    if (a.kind === 'model' && a.model) {
      const p = this.products.byId(a.model.id);
      if (p) { this.pickModel(p); if (a.color && (p.colors as string[]).includes(a.color)) this.colorSel.set(a.color); }
      return;
    }
    if (a.color) this.pickColor(a.color);
  }

  protected reset(): void {
    try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
    this.step.set(1); this.maxStep.set(1); this.type.set(DOOR_TYPES.includes('WPVC') ? 'WPVC' : (DOOR_TYPES[0] ?? 'WPVC')); this.family.set('all'); this.modelId.set(''); this.colorSel.set('');
    this.w.set(90); this.h.set(210); this.acc.set([]); this.qty.set(1); this.split.set(null);
    this.name.set(''); this.phone.set(''); this.email.set(''); this.city.set(''); this.notes.set(''); this.consent.set(false);
    this.submitted.set(false); this.failed.set(false); this.failMsg.set(''); this.restored.set(false); this.done.set(null);
  }

  protected async submit(ev: Event): Promise<void> {
    ev.preventDefault();
    this.submitted.set(true);
    const p = this.product(), res = this.result();
    if (!p || !res || !this.formValid() || this.sending()) return;
    this.sending.set(true); this.failed.set(false); this.failMsg.set('');
    try {
      const sp = this.split();
      const notes = [this.notes().trim(), sp ? this.i18n.t('site.cfg.splitNote', { now: sp.now, later: sp.later }) : ''].filter(Boolean).join('\n');
      const unit = this.unitPrice(), acc = this.accResolved(), qty = this.qty();
      const q = await this.quotes.create({
        customerName: this.name().trim(), phone: this.phone().trim(), email: this.email().trim() || undefined, city: this.city().trim() || undefined,
        notes: notes || undefined, source: 'configurator', eta: res.deliveryDate,
        lines: [{
          productId: p.id, productName: p.name, productNameEn: p.nameEn, type: p.type, family: p.family, color: this.colorSel(),
          width: this.w(), height: this.h(), qty, unitPrice: unit, accessories: acc, lineTotal: lineTotal(unit, acc, qty),
        }],
        total: lineTotal(unit, acc, qty),
      });
      this.done.set(q);
      try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
    } catch (e) {
      const a = ApiError.from(e);
      // 4xx = the server told us what is wrong (stale colour/accessory, rate limit, a field); anything else is the generic failure
      this.failMsg.set(a.status >= 400 && a.status < 500 ? crmErrorText(e, this.i18n) : '');
      this.failed.set(true);
    } finally { this.sending.set(false); }
  }

  /** "5 working days" for the count-up (re-read on language change) */
  protected readonly daysText = (n: number): string => (n === 1 ? this.i18n.t('eta.workDay1') : this.i18n.t('eta.workDays', { n }));
  protected accName(a: { ar: string; en: string }): string { return this.i18n.pick(a.ar, a.en); }
  /** the installation simulation lives in the 3D viewer */
  protected showInstall(): void { this.previewKind.set('3d'); this.viewMode.set('install'); }
  protected setPreview(k: PreviewKind): void { this.previewKind.set(k); if (k === 'wall') this.viewMode.set('orbit'); }
  protected stepLabel(s: string): string { return 'site.cfg.step.' + s; }
}
