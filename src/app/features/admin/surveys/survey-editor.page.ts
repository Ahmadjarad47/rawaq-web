import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { permChecker } from '../../../core/auth/can';
import { CrmApi } from '../../../data/http/crm.api';
import { CustomerOptionDto } from '../../../data/http/crm.mapper';
import { ConvertedSurvey } from '../../../data/http/surveys.mapper';
import { problemOpenings } from '../../../data/http/surveys.errors';
import { SIZE_LIMITS, SIZE_PRESETS } from '../../../domain/quotes/pricing';
import { today } from '../../../domain/shared/dates';
import {
  DraftError, OPENING_LIMITS, OPENING_DIRECTIONS, OpeningDirection, OpeningError, Survey, SurveyDraft, SurveyOpening, blankDraft, blankOpening, canCancel, canConvert, canDelete, canEdit, canPdf, canReopen,
  canSubmit, convertPreview, copyOpening, doorCount, draftFromSurvey, isOutOfRange, validateDraft, validateOpening,
} from '../../../domain/surveys/survey';
import { Alert, Confirm, FDatePipe, MATERIAL_UI, Modal, PageHead, Pill, PillKind, TPipe } from '../../../shared/ui';
import { ProductsFacade } from '../catalog/products.facade';
import { DirectionIcon } from './direction-icon';
import { Attachments } from '../shared/attachments/attachments';
import { MESSAGES } from './surveys.i18n';
import { SurveysFacade } from './surveys.facade';

const KIND: Record<Survey['status'], PillKind> = { draft: 'neutral', submitted: 'info', converted: 'ok', cancelled: 'bad' };
const isoOf = (d: Date | null): string => (d ? d.toLocaleDateString('sv-SE') : '');

/**
 * The survey form (new or one survey): a phone-first list of opening cards (room, size with the preset buttons, wall, direction as icons, product and colour, quantity, notes, copy / remove),
 * the size warning when an opening is outside the settings' limits, the status actions (submit, back to draft, convert with a preview, sheet PDF, cancel, delete). The server owns every rule;
 * the screen repeats the cheap ones (`domain/surveys/survey.ts`) so the surveyor sees them while typing.
 */
@Component({
  selector: 'app-survey-editor-page',
  imports: [Alert, Attachments, DirectionIcon, Modal, PageHead, Pill, RouterLink, TPipe, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './survey-editor.page.html',
  styleUrl: './survey-editor.page.scss',
})
export default class SurveyEditorPage {
  protected readonly can = permChecker();
  protected readonly i18n = inject(I18n);
  protected readonly facade = inject(SurveysFacade);
  protected readonly products = inject(ProductsFacade);
  private readonly crm = inject(CrmApi);
  private readonly router = inject(Router);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);

  protected readonly directions = OPENING_DIRECTIONS;
  protected readonly limits = OPENING_LIMITS;
  protected readonly presets = SIZE_PRESETS;
  protected readonly sizeLimits = SIZE_LIMITS;

  /** the survey as the server has it (null for a new one) */
  protected readonly survey = signal<Survey | null>(null);
  protected readonly draft = signal<SurveyDraft>(blankDraft(today()));
  protected readonly dirty = signal(false);
  protected readonly loading = signal(false);
  protected readonly notFound = signal(false);
  protected readonly busy = signal(false);
  protected readonly showErrors = signal(false);
  protected readonly serverErrors = signal<number[]>([]);
  protected readonly convertOpen = signal(false);
  protected readonly converted = signal<ConvertedSurvey | null>(null);
  protected readonly customerText = signal('');
  protected readonly customerOptions = signal<CustomerOptionDto[]>([]);

  private readonly id = toSignal(inject(ActivatedRoute).paramMap, { requireSync: true });
  protected readonly isNew = computed(() => this.id().get('id') === 'new');
  /** part 15: photos go on an opening the server already has (its id); a new opening gets them after the save */
  protected readonly savedOpenings = computed(() => new Set((this.survey()?.openings ?? []).map((o) => o.id).filter((id): id is string => !!id)));
  protected readonly editable = computed(() => this.facade.available && this.can('quotes.edit') && (!this.survey() || canEdit(this.survey()!)));
  protected readonly status = computed(() => this.survey()?.status ?? 'draft');
  protected readonly kind = computed(() => KIND[this.status()]);
  protected readonly errors = computed<DraftError[]>(() => validateDraft(this.draft()));
  protected readonly openings = computed(() => this.draft().openings);
  protected readonly openingErrors = computed(() => this.openings().map((o) => validateOpening(o)));
  protected readonly doors = computed(() => doorCount(this.openings()));
  protected readonly activeProducts = computed(() => this.products.items().filter((p) => p.active));
  protected readonly activeIds = computed(() => new Set(this.activeProducts().map((p) => p.id)));
  protected readonly preview = computed(() => convertPreview(this.openings(), this.activeIds()));
  protected readonly canConvertNow = computed(() => this.preview().blocked.length === 0 && this.preview().lines > 0);
  private customerSeq = 0;

  constructor() {
    inject(I18n).add(MESSAGES);
    void this.products.load().catch(() => undefined);
    void this.facade.loadTeams();
    effect(() => { const key = this.id().get('id'); untracked(() => void this.open(key)); });
    inject(DestroyRef).onDestroy(() => { this.customerSeq++; });
  }

  private async open(key: string | null): Promise<void> {
    this.converted.set(null); this.convertOpen.set(false); this.showErrors.set(false); this.serverErrors.set([]); this.notFound.set(false);
    if (!this.facade.available) return;
    if (!key || key === 'new') { this.survey.set(null); this.draft.set(blankDraft(today())); this.dirty.set(false); this.customerText.set(''); return; }
    if (this.survey()?.id === key) return;
    this.loading.set(true);
    try { this.apply(await this.facade.detail(key)); } catch { this.notFound.set(true); } finally { this.loading.set(false); }
  }
  private apply(s: Survey): void { this.survey.set(s); this.draft.set(draftFromSurvey(s)); this.dirty.set(false); this.customerText.set(''); this.serverErrors.set([]); }

  // ---- header ----
  protected patch(p: Partial<SurveyDraft>): void { this.draft.update((d) => ({ ...d, ...p })); this.dirty.set(true); }
  protected text(e: Event): string { return (e.target as HTMLInputElement | HTMLTextAreaElement).value; }
  protected setVisit(d: Date | null): void { this.patch({ visitDate: isoOf(d) }); }
  protected visitDate = computed(() => (this.draft().visitDate ? new Date(this.draft().visitDate + 'T00:00:00') : null));

  protected async searchCustomers(e: Event): Promise<void> {
    const q = this.text(e);
    this.customerText.set(q);
    const n = ++this.customerSeq;
    if (q.trim().length < 2) { this.customerOptions.set([]); return; }
    try { const r = await this.crm.customerOptions(q.trim(), 8); if (n === this.customerSeq) this.customerOptions.set(r.filter((c) => c.status === 'active')); } catch { /* the form works without the lookup */ }
  }
  protected pickCustomer(c: CustomerOptionDto): void {
    const d = this.draft();
    this.patch({ customerId: c.id, contactName: d.contactName.trim() ? d.contactName : c.name, phone: d.phone.trim() ? d.phone : c.phone });
    this.customerText.set(c.name); this.customerOptions.set([]);
  }
  protected clearCustomer(): void { this.patch({ customerId: null }); this.customerText.set(''); this.customerOptions.set([]); }

  // ---- openings ----
  private setOpenings(list: SurveyOpening[]): void { this.draft.update((d) => ({ ...d, openings: list })); this.dirty.set(true); }
  protected setOpening(i: number, p: Partial<SurveyOpening>): void { this.setOpenings(this.openings().map((o, x) => (x === i ? { ...o, ...p, outOfRange: undefined } : o))); }
  protected setNumber(i: number, key: 'width' | 'height' | 'wallDepth' | 'qty', e: Event): void {
    const raw = this.text(e).trim();
    this.setOpening(i, { [key]: raw === '' ? (key === 'wallDepth' ? null : 0) : Number(raw) } as Partial<SurveyOpening>);
  }
  protected addOpening(): void {
    const last = this.openings().at(-1);
    // the next opening starts from the last one (rooms of a flat are often alike), without its name
    this.setOpenings([...this.openings(), last ? { ...copyOpening(last), label: '', notes: null } : blankOpening(SIZE_PRESETS[1] ?? SIZE_PRESETS[0])]);
  }
  protected duplicate(i: number): void { const o = this.openings()[i]; const list = [...this.openings()]; list.splice(i + 1, 0, copyOpening(o)); this.setOpenings(list); }
  protected removeOpening(i: number): void { this.setOpenings(this.openings().filter((_, x) => x !== i)); }
  protected setPreset(i: number, p: { w: number; h: number }): void { this.setOpening(i, { width: p.w, height: p.h }); }
  protected setProduct(i: number, id: string | null): void {
    const product = id ? this.products.items().find((p) => p.id === id) : undefined;
    const o = this.openings()[i];
    const color = product ? (o.color && product.colors.includes(o.color) ? o.color : product.colors[0] ?? null) : null;
    this.setOpening(i, { productId: id || null, color, productName: product?.name ?? null, productNameEn: product?.nameEn ?? null });
  }
  protected colorsOf(o: SurveyOpening): string[] { return this.products.items().find((p) => p.id === o.productId)?.colors ?? (o.color ? [o.color] : []); }
  protected step(i: number, by: number): void { this.setOpening(i, { qty: Math.min(OPENING_LIMITS.maxQty, Math.max(OPENING_LIMITS.minQty, (this.openings()[i].qty || 0) + by)) }); }
  protected outOfRange = (o: SurveyOpening): boolean => !validateOpening(o).includes('width') && !validateOpening(o).includes('height') && isOutOfRange(o, SIZE_LIMITS);
  protected hasError = (i: number, e: OpeningError): boolean => this.showErrors() && this.openingErrors()[i]?.includes(e);
  protected flagged = (i: number): boolean => this.serverErrors().includes(i + 1);
  protected colorLabel = (code: string): string => this.i18n.t('color.' + code);
  protected productLabel = (id: string | null | undefined, fallback?: string | null): string => {
    const p = this.products.items().find((x) => x.id === id);
    return p ? this.i18n.pick(p.name, p.nameEn) : fallback ?? '';
  };

  // ---- commands ----
  private async run<T>(fn: () => Promise<T>, onError?: (e: unknown) => void): Promise<T | null> {
    if (this.busy()) return null;
    this.busy.set(true);
    try { return await fn(); } catch (e) {
      this.serverErrors.set(problemOpenings(e));
      this.toast.show(this.facade.errorText(e), 4500);
      onError?.(e);
      if (this.facade.isConflict(e) && this.survey()) void this.reload();
      return null;
    } finally { this.busy.set(false); }
  }
  private async reload(): Promise<void> { const s = this.survey(); if (!s) return; try { this.apply(await this.facade.detail(s.id)); } catch { this.notFound.set(true); } }

  protected valid(): boolean {
    this.showErrors.set(true);
    if (this.errors().length) { this.toast.show(this.i18n.t(this.errors().includes('openings') && this.openings().length > OPENING_LIMITS.maxOpenings ? 'surveys.err.limit' : 'surveys.err.' + this.firstError()), 3500); return false; }
    return true;
  }
  private firstError(): string { const e = this.errors()[0]; return e === 'visitDate' ? 'visit' : e; }

  /** saves the form (POST for a new survey: idempotent by its client id, PUT with the ETag otherwise); true when the server has it */
  protected async save(quiet = false): Promise<boolean> {
    if (!this.editable() || !this.valid()) return false;
    const created = !this.survey();
    const saved = await this.run(() => this.facade.save(this.survey(), this.draft()));
    if (!saved) return false;
    this.apply(saved);
    if (!quiet) this.toast.show(created ? this.i18n.t('surveys.created', { no: saved.no }) : this.i18n.t('surveys.saved'));
    if (created) void this.router.navigate(['/admin/surveys', saved.id], { replaceUrl: true });
    return true;
  }
  protected async submit(): Promise<void> {
    if (this.dirty() || !this.survey()) { if (!(await this.save(true))) return; }
    const s = this.survey();
    if (!s) return;
    const r = await this.run(() => this.facade.act(s, 'submit'));
    if (r) { this.apply(r); this.toast.show(this.i18n.t('surveys.submitted')); }
  }
  protected async reopen(): Promise<void> {
    const s = this.survey();
    const r = s ? await this.run(() => this.facade.act(s, 'reopen')) : null;
    if (r) { this.apply(r); this.toast.show(this.i18n.t('surveys.reopened')); }
  }
  protected async cancelSurvey(): Promise<void> {
    const s = this.survey();
    if (!s || !(await this.confirm.ask(this.i18n.t('surveys.cancelConfirm', { no: s.no })))) return;
    const r = await this.run(() => this.facade.act(s, 'cancel'));
    if (r) { this.apply(r); this.toast.show(this.i18n.t('surveys.cancelled')); }
  }
  protected async remove(): Promise<void> {
    const s = this.survey();
    if (!s || !(await this.confirm.ask(this.i18n.t('surveys.deleteConfirm', { no: s.no })))) return;
    const done = await this.run(async () => { await this.facade.remove(s); return true; });
    if (done) { this.toast.show(this.i18n.t('surveys.deleted')); void this.router.navigate(['/admin/surveys']); }
  }
  protected async pdf(): Promise<void> {
    const s = this.survey();
    if (!s) return;
    if (this.dirty() && this.editable() && !(await this.save(true))) return;
    const r = await this.run(() => this.facade.openSheet(this.survey()!));
    if (r === 'downloaded') this.toast.show(this.i18n.t('surveys.pdfDownloaded'));
  }
  protected openConvert(): void { this.serverErrors.set([]); this.convertOpen.set(true); }
  protected async convert(): Promise<void> {
    const s = this.survey();
    if (!s) return;
    const r = await this.run(() => this.facade.convert(s), () => this.convertOpen.set(false));
    if (r) { this.apply(r.survey); this.converted.set(r); }
  }
  protected closeConvert(): void { this.convertOpen.set(false); this.converted.set(null); }
  protected openQuote(id: string): void { this.closeConvert(); void this.router.navigate(['/admin/quotes'], { queryParams: { open: id } }); }

  protected can2 = {
    submit: (s: Survey) => canSubmit(s), reopen: (s: Survey) => canReopen(s), convert: (s: Survey) => canConvert(s), cancel: (s: Survey) => canCancel(s), del: (s: Survey) => canDelete(s), pdf: (s: Survey) => canPdf(s),
  };
  protected dirLabel = (d: OpeningDirection): string => this.i18n.t('surveys.dir.' + d);
}
