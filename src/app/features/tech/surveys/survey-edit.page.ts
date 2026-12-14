import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { PublicProductDto } from '../../../data/http/catalog.mapper';
import { today } from '../../../domain/shared/dates';
import { SIZE_LIMITS, SIZE_PRESETS } from '../../../domain/quotes/pricing';
import {
  DraftError, OPENING_DIRECTIONS, OPENING_LIMITS, OpeningDirection, Survey, SurveyDraft, SurveyOpening, blankDraft, blankOpening, copyOpening, doorCount, draftFromSurvey, isOutOfRange,
  validateDraft, validateOpening,
} from '../../../domain/surveys/survey';
import { surveyTargetOf } from '../../../domain/tech/tech';
import { Icon } from '../../../shared/ui/icon';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { TechData } from '../data/tech-data';
import { QueueList } from '../parts/queue-list';
import { TechDialog, TechToast } from '../ui/tech-ui';

type Num = 'width' | 'height' | 'wallDepth' | 'qty';

/**
 * The site survey on the phone (spec 17 R11, R12, section 6.4): the header and the openings, made for one hand and no network. A new survey gets its client id here and is queued as
 * a create (idempotent on the server, spec 21 R4); edits before it is sent rewrite that create; a sent draft is replaced with If-Match; "submit" queues the submit after the save.
 * The models and their colours come from the public catalogue, kept for offline use.
 */
@Component({
  selector: 'app-tech-survey-edit',
  imports: [RouterLink, Icon, TPipe, QueueList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './survey-edit.page.html',
  styleUrl: './survey-edit.page.scss',
})
export default class SurveyEditPage {
  /** the server id or, for a survey made offline, its client id; absent on /tech/surveys/new */
  readonly id = input<string | undefined>(undefined);
  protected readonly i18n = inject(I18n);
  private readonly data = inject(TechData);
  private readonly router = inject(Router);
  private readonly toast = inject(TechToast);
  private readonly dialog = inject(TechDialog);

  protected readonly loading = signal(true);
  protected readonly missing = signal(false);
  protected readonly server = signal<Survey | null>(null);
  protected readonly draft = signal<SurveyDraft | null>(null);
  protected readonly products = signal<PublicProductDto[]>([]);
  protected readonly errors = signal<DraftError[]>([]);
  protected readonly tried = signal(false);
  protected readonly dirs = OPENING_DIRECTIONS;
  protected readonly presets = SIZE_PRESETS;
  protected readonly L = OPENING_LIMITS;
  protected readonly teams = computed(() => this.data.me()?.teams ?? []);
  protected readonly readonly = computed(() => !!this.server() && this.server()!.status !== 'draft');
  protected readonly doors = computed(() => doorCount(this.draft()?.openings ?? []));
  protected readonly target = computed(() => surveyTargetOf(this.server()?.id ?? this.draft()?.clientId ?? ''));

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.open(id));
    });
    void this.data.products().then((p) => this.products.set(p));
  }

  private async open(id: string | undefined): Promise<void> {
    this.loading.set(true);
    this.missing.set(false);
    if (!id) {
      const me = this.data.me() ?? (await this.data.cachedMe());
      this.server.set(null);
      this.draft.set({ ...blankDraft(today()), teamId: me?.teams[0]?.id ?? null, surveyor: me?.name ?? '' });
      this.loading.set(false);
      return;
    }
    const r = await this.data.survey(id);
    if (r.local && r.draft) { this.server.set(null); this.draft.set(r.draft); }
    else if (r.value) { this.server.set(r.value); this.draft.set(draftFromSurvey(r.value)); }
    else { this.missing.set(true); this.draft.set(null); }
    this.loading.set(false);
  }

  /* ---------- editing ---------- */

  protected set<K extends keyof SurveyDraft>(key: K, value: SurveyDraft[K]): void {
    this.draft.update((d) => (d ? { ...d, [key]: value } : d));
    if (this.tried()) this.errors.set(validateDraft(this.draft()!));
  }
  private openings(change: (o: SurveyOpening[]) => SurveyOpening[]): void {
    this.draft.update((d) => (d ? { ...d, openings: change(d.openings) } : d));
  }
  protected addOpening(): void { this.openings((o) => [...o, blankOpening(SIZE_PRESETS[0] ? { w: SIZE_PRESETS[0].w, h: SIZE_PRESETS[0].h } : undefined)]); }
  protected copy(i: number): void { this.openings((o) => [...o.slice(0, i + 1), copyOpening(o[i]), ...o.slice(i + 1)]); }
  protected remove(i: number): void { this.openings((o) => o.filter((_, k) => k !== i)); }
  protected setText(i: number, key: 'label' | 'notes', value: string): void { this.openings((o) => o.map((x, k) => (k === i ? { ...x, [key]: value } : x))); }
  protected setNum(i: number, key: Num, raw: string): void {
    const n = raw.trim() === '' ? (key === 'wallDepth' ? null : Number.NaN) : Number(raw);
    this.openings((o) => o.map((x, k) => (k === i ? { ...x, [key]: n } : x)));
  }
  protected setDir(i: number, d: OpeningDirection): void { this.openings((o) => o.map((x, k) => (k === i ? { ...x, direction: d } : x))); }
  protected preset(i: number, w: number, h: number): void { this.openings((o) => o.map((x, k) => (k === i ? { ...x, width: w, height: h } : x))); }
  protected setProduct(i: number, id: string): void {
    const p = this.products().find((x) => x.id === id);
    this.openings((o) => o.map((x, k) => (k === i ? { ...x, productId: id || null, color: p && x.color && p.colors.includes(x.color) ? x.color : p?.colors[0] ?? null } : x)));
  }
  protected setColor(i: number, c: string): void { this.openings((o) => o.map((x, k) => (k === i ? { ...x, color: c || null } : x))); }

  protected colorsOf(o: SurveyOpening): string[] { return this.products().find((p) => p.id === o.productId)?.colors ?? []; }
  protected colorName(code: string): string { const k = 'color.' + code; const t = this.i18n.t(k); return t === k ? code : t; }
  protected productName(p: PublicProductDto): string { return this.i18n.pick(p.name, p.nameEn); }
  protected bad(o: SurveyOpening, field: string): boolean { return this.tried() && validateOpening(o).includes(field as never); }
  protected outOfRange(o: SurveyOpening): boolean { return Number.isFinite(o.width) && Number.isFinite(o.height) && isOutOfRange(o, SIZE_LIMITS); }
  protected has(e: DraftError): boolean { return this.errors().includes(e); }

  /* ---------- save and submit (queued) ---------- */

  private valid(): SurveyDraft | null {
    const d = this.draft();
    if (!d) return null;
    this.tried.set(true);
    this.errors.set(validateDraft(d));
    if (this.errors().length) { this.toast.show(this.i18n.t('tech.survey.errors')); return null; }
    return d;
  }

  protected async save(): Promise<void> {
    const d = this.valid();
    if (!d) return;
    await this.data.saveSurvey(d, this.server());
    this.toast.show(this.i18n.t('tech.survey.saved'));
    if (!this.id()) await this.router.navigate(['/tech/surveys', d.clientId], { replaceUrl: true });
  }

  protected async submit(): Promise<void> {
    const d = this.valid();
    if (!d) return;
    if (!d.openings.length) { this.toast.show(this.i18n.t('tech.survey.noOpenings')); return; }
    if (!(await this.dialog.ask(this.i18n.t('tech.survey.confirmSubmit'), { yes: this.i18n.t('tech.survey.submit'), no: this.i18n.t('tech.confirm.no') }))) return;
    await this.data.saveSurvey(d, this.server());
    await this.data.submitSurvey(d.clientId, this.server());
    this.toast.show(this.i18n.t('tech.survey.submitted'));
    await this.router.navigate(['/tech/surveys']);
  }

  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected num(v: number | null | undefined): string { return v == null || Number.isNaN(v) ? '' : String(v); }
}
