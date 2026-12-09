import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { permChecker } from '../../../core/auth/can';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { COMPANY_LIMITS, CompanyInfo, DEFAULT_COMPANY, normalizeCompany, validateCompany } from '../../../domain/company/company';
import { Alert, MATERIAL_UI, PageHead, TPipe } from '../../../shared/ui';
import { failedRulesOf, setupErrorText } from './setup.errors';
import { SettingsFacade } from './setup.facade';
import { MESSAGES } from './setup.i18n';

type DocLang = 'ar' | 'en';

/** The document header as it prints on the invoice / receipt (logo, name, address, CR number, document title): a small live preview of the form beside it. */
@Component({
  selector: 'app-company-preview',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: block; container-type: inline-size; }
    .paper { background: #fff; color: #1c1c1a; border: 1px solid var(--line); border-radius: 14px; box-shadow: var(--sh); padding: 1.25rem 1.25rem 1rem; display: grid; gap: 1rem; font-family: var(--fb); }
    .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; padding-block-end: .9rem; border-block-end: 3px solid #1c1c1a; }
    .brand { display: flex; align-items: center; gap: .75rem; min-inline-size: 0; flex: 1; }
    .brand > div { min-inline-size: 0; }
    .logo { inline-size: 3rem; block-size: 3rem; flex: none; border-radius: 12px; background: #1c1c1a; object-fit: contain; padding: .2rem; }
    .brand h3 { margin: 0; font-family: var(--fh); font-size: 1.05rem; line-height: 1.35; overflow-wrap: break-word; }
    .brand p { margin: .15rem 0 0; font-size: .78rem; line-height: 1.6; color: #6b6a64; overflow-wrap: break-word; white-space: pre-line; }
    .ph { opacity: .45; }
    .doc { text-align: end; flex: none; }
    .doc h4 { margin: 0; font-family: var(--fh); font-size: 1.35rem; letter-spacing: .02em; }
    .no { display: inline-block; margin-block-start: .35rem; padding: .15rem .6rem; border: 1px solid #e2dcd0; border-radius: 8px; background: #f2ede4; font-weight: 700; font-size: .78rem; font-variant-numeric: tabular-nums; }
    .bars { display: grid; gap: .45rem; }
    .bars i { display: block; block-size: .55rem; border-radius: 99px; background: #f2ede4; }
    .bars i:nth-child(1) { inline-size: 100%; background: #e7e1d5; }
    .bars i:nth-child(2) { inline-size: 86%; }
    .bars i:nth-child(3) { inline-size: 72%; }
    .foot { padding-block-start: .7rem; border-block-start: 1px solid #e2dcd0; font-size: .74rem; line-height: 1.7; color: #6b6a64; min-block-size: 1.4rem; overflow-wrap: anywhere; white-space: pre-line; }
    /* the preview sits in a narrow side column: stack by the card's own width, not the viewport's */
    @container (max-width: 380px) { .head { flex-direction: column-reverse; gap: .75rem; } .doc { text-align: start; } }
  `,
  template: `
    <div class="paper" [attr.dir]="lang() === 'ar' ? 'rtl' : 'ltr'" [attr.lang]="lang()" role="img" [attr.aria-label]="'setup.company.preview' | t">
      <div class="head">
        <div class="brand">
          <img class="logo" src="logo-88.webp" width="48" height="48" alt="" />
          <div>
            <h3 [class.ph]="!name()">{{ name() || fallback().name }}</h3>
            <p [class.ph]="!address()">{{ address() || fallback().address }}@if (company().crNo.trim()) {<br />{{ cr() }}: <span dir="ltr">{{ company().crNo.trim() }}</span>}</p>
          </div>
        </div>
        <div class="doc">
          <h4>{{ title() }}</h4>
          <span class="no" dir="ltr">INV-2026-00012</span>
        </div>
      </div>
      <div class="bars" aria-hidden="true"><i></i><i></i><i></i></div>
      @if (note()) { <div class="foot">{{ note() }}</div> }
    </div>`,
})
export class CompanyPreview {
  readonly company = input.required<CompanyInfo>();
  readonly lang = input.required<DocLang>();
  protected readonly name = computed(() => (this.lang() === 'ar' ? this.company().nameAr : this.company().nameEn).trim());
  protected readonly address = computed(() => (this.lang() === 'ar' ? this.company().addressAr : this.company().addressEn).trim());
  protected readonly note = computed(() => (this.lang() === 'ar' ? this.company().noteAr : this.company().noteEn).trim());
  /** the placeholder shown while a field is empty */
  protected readonly fallback = computed(() => ({
    name: this.lang() === 'ar' ? DEFAULT_COMPANY.nameAr : DEFAULT_COMPANY.nameEn,
    address: this.lang() === 'ar' ? DEFAULT_COMPANY.addressAr : DEFAULT_COMPANY.addressEn,
  }));
  /** the document words follow the document language, not the UI language */
  protected readonly title = computed(() => (this.lang() === 'ar' ? 'فاتورة' : 'Invoice'));
  protected readonly cr = computed(() => (this.lang() === 'ar' ? 'سجل تجاري' : 'CR no.'));
}

/** Company details (part 13): the name / address / CR number / terms line the server prints on every invoice, receipt and Excel header. */
@Component({
  selector: 'app-company-setup-page',
  imports: [PageHead, TPipe, Alert, CompanyPreview, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .layout { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 1rem; align-items: start; }
    .side { position: sticky; inset-block-start: 1rem; display: grid; gap: .75rem; }
    .side-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem; }
    .side-head h2 { margin: 0; font-size: 1rem; }
    .span2 { grid-column: 1 / -1; }
    h2.sec { margin: 0; font-size: 1.05rem; }
    mat-form-field { inline-size: 100%; }
    .actions { display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; }
    @media (max-width: 960px) { .layout { grid-template-columns: 1fr; } .side { position: static; order: -1; } }
  `,
  template: `
    <div class="stack">
      <app-page-head [title]="'setup.company.title' | t" [sub]="'setup.sub.company' | t" />
      <div class="layout">
        <div class="page">
          <form class="stack" (submit)="$event.preventDefault(); save()">
            @if (!canEdit()) { <app-alert kind="info">{{ 'setup.company.readonly' | t }}</app-alert> }
            <h2 class="sec">{{ 'setup.company.identity' | t }}</h2>
            <div class="grid2">
              <mat-form-field>
                <mat-label>{{ 'setup.company.nameAr' | t }}</mat-label>
                <input matInput type="text" dir="rtl" [attr.maxlength]="limits.nameMax" [readonly]="!canEdit()" [value]="form().nameAr" (input)="set('nameAr', val($event))" />
                <mat-hint align="end" dir="ltr">{{ form().nameAr.length }}/{{ limits.nameMax }}</mat-hint>
              </mat-form-field>
              <mat-form-field>
                <mat-label>{{ 'setup.company.nameEn' | t }}</mat-label>
                <input matInput type="text" dir="ltr" [attr.maxlength]="limits.nameMax" [readonly]="!canEdit()" [value]="form().nameEn" (input)="set('nameEn', val($event))" />
                <mat-hint align="end" dir="ltr">{{ form().nameEn.length }}/{{ limits.nameMax }}</mat-hint>
              </mat-form-field>
              <mat-form-field class="span2">
                <mat-label>{{ 'setup.company.crNo' | t }}</mat-label>
                <input matInput type="text" dir="ltr" [attr.maxlength]="limits.crNo" [readonly]="!canEdit()" [value]="form().crNo" (input)="set('crNo', val($event))" />
              </mat-form-field>
            </div>
            <h2 class="sec">{{ 'setup.company.texts' | t }}</h2>
            <div class="grid2">
              <mat-form-field>
                <mat-label>{{ 'setup.company.addressAr' | t }}</mat-label>
                <textarea matInput rows="2" dir="rtl" [attr.maxlength]="limits.address" [readonly]="!canEdit()" [value]="form().addressAr" (input)="set('addressAr', val($event))"></textarea>
                <mat-hint align="end" dir="ltr">{{ form().addressAr.length }}/{{ limits.address }}</mat-hint>
              </mat-form-field>
              <mat-form-field>
                <mat-label>{{ 'setup.company.addressEn' | t }}</mat-label>
                <textarea matInput rows="2" dir="ltr" [attr.maxlength]="limits.address" [readonly]="!canEdit()" [value]="form().addressEn" (input)="set('addressEn', val($event))"></textarea>
                <mat-hint align="end" dir="ltr">{{ form().addressEn.length }}/{{ limits.address }}</mat-hint>
              </mat-form-field>
              <mat-form-field>
                <mat-label>{{ 'setup.company.noteAr' | t }}</mat-label>
                <textarea matInput rows="3" dir="rtl" [attr.maxlength]="limits.note" [readonly]="!canEdit()" [value]="form().noteAr" (input)="set('noteAr', val($event))"></textarea>
                <mat-hint align="end" dir="ltr">{{ form().noteAr.length }}/{{ limits.note }}</mat-hint>
              </mat-form-field>
              <mat-form-field>
                <mat-label>{{ 'setup.company.noteEn' | t }}</mat-label>
                <textarea matInput rows="3" dir="ltr" [attr.maxlength]="limits.note" [readonly]="!canEdit()" [value]="form().noteEn" (input)="set('noteEn', val($event))"></textarea>
                <mat-hint align="end" dir="ltr">{{ form().noteEn.length }}/{{ limits.note }}</mat-hint>
              </mat-form-field>
            </div>
            <p class="muted">{{ 'setup.company.noteHint' | t }}</p>
            @if (errors().length) {
              <app-alert kind="bad">@for (e of errors(); track e) { <span style="display:block">{{ ruleText(e) }}</span> }</app-alert>
            }
            @if (canEdit()) { <div class="actions"><button matButton="filled" type="submit" [disabled]="saving()">{{ 'common.save' | t }}</button></div> }
          </form>
        </div>

        <aside class="page side" [attr.aria-label]="'setup.company.preview' | t">
          <div class="side-head">
            <h2>{{ 'setup.company.preview' | t }}</h2>
            <mat-button-toggle-group [value]="docLang()" (change)="docLang.set($event.value)" [hideSingleSelectionIndicator]="true" [attr.aria-label]="'setup.company.previewLang' | t">
              <mat-button-toggle value="ar">العربية</mat-button-toggle>
              <mat-button-toggle value="en">English</mat-button-toggle>
            </mat-button-toggle-group>
          </div>
          <app-company-preview [company]="form()" [lang]="docLang()" />
        </aside>
      </div>
    </div>`,
})
export default class CompanySetupPage {
  private readonly facade = inject(SettingsFacade);
  private readonly toast = inject(Toast);
  private readonly i18n = inject(I18n);
  protected readonly can = permChecker();
  protected readonly limits = COMPANY_LIMITS;
  protected readonly form = signal<CompanyInfo>({ ...DEFAULT_COMPANY });
  protected readonly errors = signal<string[]>([]);
  protected readonly saving = signal(false);
  protected readonly docLang = signal<DocLang>(this.i18n.lang());
  /** editing needs `setup.edit` (everyone who can open the page may look) */
  protected readonly canEdit = computed(() => this.can('setup.edit'));
  private filled = false;

  constructor() {
    this.i18n.add(MESSAGES);
    void this.facade.loadAdmin().catch((e) => this.toast.show(setupErrorText(e, this.i18n)));
    effect(() => {
      const s = this.facade.byId('main');
      if (!s || this.filled) return;
      this.filled = true;
      this.form.set({ ...DEFAULT_COMPANY, ...(s.company ?? {}) });
    });
  }
  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected set(k: keyof CompanyInfo, v: string): void { this.form.update((f) => ({ ...f, [k]: v })); }
  /** failedRules from the server (or ours) -> Arabic/English text; an unknown rule shows as is */
  protected ruleText(rule: string): string {
    const k = 'setup.company.err.' + rule;
    const t = this.i18n.t(k);
    return t === k ? rule : t;
  }

  protected async save(): Promise<void> {
    if (!this.canEdit() || this.saving()) return;
    const c = normalizeCompany(this.form());
    const bad = validateCompany(c);
    this.errors.set(bad);
    if (bad.length || !this.facade.byId('main')) return;
    this.saving.set(true);
    try {
      await this.facade.saveCompany(c);
    } catch (e) {
      const rules = failedRulesOf(e);
      if (rules.length) this.errors.set(rules); else this.toast.show(setupErrorText(e, this.i18n), 5000);
      return;
    } finally { this.saving.set(false); }
    this.form.set(c);
    this.toast.show(this.i18n.t('setup.updated'));
  }
}
