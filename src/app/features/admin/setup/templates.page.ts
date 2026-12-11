import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked, viewChild, ElementRef } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { permChecker } from '../../../core/auth/can';
import { Toast } from '../../../core/toast.service';
import { MessagingApi } from '../../../data/http/messaging.api';
import { MessageLang, MessageTemplate, TEMPLATE_MAX, TemplateSave, unknownVariables } from '../../../domain/messaging/messaging';
import { Alert, Empty, MATERIAL_UI, PageHead, Pill, TPipe } from '../../../shared/ui';
import { MESSAGES } from '../messages/messages.i18n';
import { TemplatesFacade } from '../messages/messages.facade';
import { messagingErrorText } from '../messages/messaging.errors';
import { failedRulesOf } from './setup.errors';

/** the draft text with each `{variable}` shown as a sample marker (used while there are unsaved edits; the server renders the saved text) */
export const renderDraft = (text: string, vars: readonly string[]): string => text.replace(/\{([^{}\s]+)\}/g, (m, v: string) => (vars.includes(v) ? `‹${v}›` : m));

/** `setup/templates`: list of message templates, AR/EN editor with variable buttons, char counter, live preview, active toggle, save with If-Match. */
@Component({
  selector: 'app-templates-setup-page',
  imports: [PageHead, TPipe, Alert, Empty, Pill, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .layout { display: grid; grid-template-columns: minmax(14rem, 18rem) 1fr; gap: 1rem; align-items: start; }
    @media (max-width: 900px) { .layout { grid-template-columns: 1fr; } }
    .list { display: grid; gap: .25rem; margin: 0; padding: 0; list-style: none; }
    .list button { inline-size: 100%; text-align: start; display: grid; gap: .15rem; padding: .6rem .75rem; border: 1px solid transparent; border-radius: 10px; background: transparent; color: inherit; cursor: pointer; }
    .list button:hover { background: var(--bg); }
    .list button[aria-current='true'] { border-color: var(--brass); background: color-mix(in srgb, var(--brass) 10%, transparent); }
    .list small { color: var(--mut); }
    mat-form-field { inline-size: 100%; }
    .vars { display: flex; flex-wrap: wrap; gap: .35rem; align-items: center; }
    .vars .mono { direction: ltr; }
    .counter { text-align: end; font-size: .8rem; color: var(--mut); }
    .counter.over { color: var(--bad); font-weight: 700; }
    .preview { white-space: pre-wrap; margin: 0; padding: .9rem 1rem; border: 1px solid var(--line); border-radius: 10px; background: var(--bg); line-height: 1.8; min-block-size: 3rem; }
    .head { display: flex; flex-wrap: wrap; gap: .5rem 1rem; align-items: center; justify-content: space-between; }
  `,
  template: `
    <div class="stack">
      <app-page-head [title]="'tpl.title' | t" [sub]="'tpl.sub' | t" />
      @if (!canEdit()) { <app-alert kind="info">{{ 'tpl.readonly' | t }}</app-alert> }
      @if (loadError()) { <app-alert kind="bad">{{ loadError() }}</app-alert> }
      <div class="layout">
        <div class="page">
          <h2>{{ 'tpl.list' | t }}</h2>
          @if (!facade.items().length) {
            <p class="muted" role="status">{{ (facade.loadedOnce() ? 'tpl.empty' : 'notif.loading') | t }}</p>
          } @else {
            <ul class="list">
              @for (t of facade.items(); track t.code) {
                <li><button type="button" [attr.aria-current]="t.code === code()" (click)="select(t.code)">
                  <b>{{ i18n.pick(t.name.ar, t.name.en) }}</b>
                  <small><span class="mono" dir="ltr">{{ t.code }}</span> · {{ 'tpl.owner' | t: { n: t.ownerPart } }}@if (!t.active) { · {{ 'tpl.inactive' | t }} }</small>
                </button></li>
              }
            </ul>
          }
        </div>

        @if (current(); as t) {
          <form class="page stack" (submit)="$event.preventDefault(); save()">
            <div class="head">
              <h2>{{ i18n.pick(t.name.ar, t.name.en) }} <small class="mono muted" dir="ltr">{{ t.code }}</small></h2>
              @if (dirty()) { <app-pill kind="warn">{{ 'tpl.dirty' | t }}</app-pill> }
            </div>

            <div class="vars">
              <span class="muted">{{ 'tpl.variables' | t }}:</span>
              @for (v of t.variables; track v) {
                <button matButton="outlined" type="button" class="mono" [disabled]="!canEdit()" (click)="insert(v)">{{ '{' + v + '}' }}</button>
              }
            </div>

            <div>
              <mat-form-field>
                <mat-label>{{ 'tpl.bodyAr' | t }}</mat-label>
                <textarea #taAr matInput dir="rtl" rows="5" [value]="bodyAr()" (input)="bodyAr.set(val($event))" (focus)="focused.set('ar')" [disabled]="!canEdit()"></textarea>
              </mat-form-field>
              <div class="counter" [class.over]="bodyAr().length > max">{{ 'tpl.counter' | t: { n: bodyAr().length, max: max } }}</div>
            </div>
            <div>
              <mat-form-field>
                <mat-label>{{ 'tpl.bodyEn' | t }}</mat-label>
                <textarea #taEn matInput dir="ltr" rows="5" [value]="bodyEn()" (input)="bodyEn.set(val($event))" (focus)="focused.set('en')" [disabled]="!canEdit()"></textarea>
              </mat-form-field>
              <div class="counter" [class.over]="bodyEn().length > max">{{ 'tpl.counter' | t: { n: bodyEn().length, max: max } }}</div>
            </div>

            <div class="grid2">
              <mat-form-field><mat-label>{{ 'tpl.subjectAr' | t }}</mat-label><input matInput dir="rtl" [value]="subjectAr()" (input)="subjectAr.set(val($event))" [disabled]="!canEdit()" /></mat-form-field>
              <mat-form-field><mat-label>{{ 'tpl.subjectEn' | t }}</mat-label><input matInput dir="ltr" [value]="subjectEn()" (input)="subjectEn.set(val($event))" [disabled]="!canEdit()" /></mat-form-field>
            </div>
            <mat-form-field><mat-label>{{ 'tpl.waName' | t }}</mat-label><input matInput dir="ltr" [value]="waName()" (input)="waName.set(val($event))" [disabled]="!canEdit()" /></mat-form-field>
            <div><mat-slide-toggle [checked]="active()" (change)="active.set($event.checked)" [disabled]="!canEdit()">{{ 'tpl.active' | t }}</mat-slide-toggle></div>

            <div class="stack">
              <div class="head">
                <h2>{{ 'tpl.preview' | t }} <small class="muted">{{ (dirty() ? 'tpl.previewDraft' : 'tpl.previewSaved') | t }}</small></h2>
                <mat-button-toggle-group class="seg" hideSingleSelectionIndicator [value]="previewLang()" (change)="previewLang.set($event.value)" [attr.aria-label]="'tpl.previewLang' | t">
                  <mat-button-toggle value="ar">{{ 'msg.lang.ar' | t }}</mat-button-toggle>
                  <mat-button-toggle value="en">{{ 'msg.lang.en' | t }}</mat-button-toggle>
                </mat-button-toggle-group>
              </div>
              <p class="preview" [attr.dir]="previewLang() === 'ar' ? 'rtl' : 'ltr'" aria-live="polite">{{ preview() }}</p>
            </div>

            @if (errors().length) {
              <app-alert kind="bad">@for (e of errors(); track e) { <span style="display:block">{{ ruleText(e) }}</span> }</app-alert>
            }
            @if (canEdit()) {
              <div class="row">
                <button matButton="filled" type="submit" [disabled]="saving() || !dirty()">{{ 'common.save' | t }}</button>
                <button matButton="text" type="button" [disabled]="!dirty()" (click)="fill(t)">{{ 'tpl.revert' | t }}</button>
              </div>
            }
          </form>
        } @else if (facade.items().length) {
          <div class="page"><app-empty icon="message" [title]="'tpl.select' | t" /></div>
        }
      </div>
    </div>`,
})
export default class TemplatesSetupPage {
  protected readonly facade = inject(TemplatesFacade);
  private readonly api = inject(MessagingApi);
  private readonly toast = inject(Toast);
  protected readonly i18n = inject(I18n);
  protected readonly can = permChecker();
  protected readonly canEdit = computed(() => this.can('setup.edit'));
  protected readonly max = TEMPLATE_MAX;
  protected readonly code = signal<string | null>(null);
  protected readonly current = computed(() => this.facade.byCode(this.code()));
  protected readonly bodyAr = signal('');
  protected readonly bodyEn = signal('');
  protected readonly subjectAr = signal('');
  protected readonly subjectEn = signal('');
  protected readonly waName = signal('');
  protected readonly active = signal(true);
  protected readonly errors = signal<string[]>([]);
  protected readonly saving = signal(false);
  protected readonly loadError = signal('');
  protected readonly focused = signal<MessageLang>('ar');
  protected readonly previewLang = signal<MessageLang>('ar');
  protected readonly preview = signal('');
  private readonly taAr = viewChild<ElementRef<HTMLTextAreaElement>>('taAr');
  private readonly taEn = viewChild<ElementRef<HTMLTextAreaElement>>('taEn');
  private previewSeq = 0;

  protected readonly dirty = computed(() => {
    const t = this.current();
    return !!t && (this.bodyAr() !== t.bodyAr || this.bodyEn() !== t.bodyEn || this.subjectAr() !== (t.emailSubjectAr ?? '') || this.subjectEn() !== (t.emailSubjectEn ?? '')
      || this.waName() !== (t.whatsappTemplateName ?? '') || this.active() !== t.active);
  });

  constructor() {
    this.i18n.add(MESSAGES);
    void this.facade.load().catch((e) => this.loadError.set(messagingErrorText(e, this.i18n)));
    // a different template (or a fresh version after a save / live refresh while clean) refills the editor
    let lastKey = '';
    effect(() => {
      const t = this.current();
      if (!t) return;
      const key = t.code + '@' + t.version;
      untracked(() => { if (key !== lastKey && (t.code !== lastKey.split('@')[0] || !this.dirty())) this.fill(t); lastKey = key; });
    });
    effect(() => {
      const t = this.current(), lang = this.previewLang(), ar = this.bodyAr(), en = this.bodyEn(), dirty = this.dirty();
      if (!t) { this.preview.set(''); return; }
      if (dirty) { this.preview.set(renderDraft(lang === 'ar' ? ar : en, t.variables)); return; }
      const n = ++this.previewSeq;
      this.api.previewTemplate(t.code, lang).then((r) => { if (n === this.previewSeq) this.preview.set(r.body); }, () => { if (n === this.previewSeq) this.preview.set(lang === 'ar' ? t.bodyAr : t.bodyEn); });
    });
  }

  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected select(code: string): void { this.code.set(code); }
  protected fill(t: MessageTemplate): void {
    this.bodyAr.set(t.bodyAr); this.bodyEn.set(t.bodyEn); this.subjectAr.set(t.emailSubjectAr ?? ''); this.subjectEn.set(t.emailSubjectEn ?? '');
    this.waName.set(t.whatsappTemplateName ?? ''); this.active.set(t.active); this.errors.set([]);
  }

  /** inserts `{variable}` at the caret of the textarea that was focused last (end of the text when it never was) */
  protected insert(v: string): void {
    const lang = this.focused();
    const el = (lang === 'ar' ? this.taAr() : this.taEn())?.nativeElement;
    const sig = lang === 'ar' ? this.bodyAr : this.bodyEn;
    const text = sig();
    const at = `{${v}}`;
    const s = el?.selectionStart ?? text.length, e = el?.selectionEnd ?? s;
    sig.set(text.slice(0, s) + at + text.slice(e));
    if (el) { el.value = sig(); const pos = s + at.length; queueMicrotask(() => { el.focus(); el.setSelectionRange(pos, pos); }); }
  }

  protected ruleText(rule: string): string {
    if (rule.startsWith('unknownVariable:')) return this.i18n.t('tpl.err.unknownVariable', { v: rule.slice('unknownVariable:'.length) });
    const k = 'tpl.err.' + rule;
    const t = this.i18n.t(k);
    return t === k ? rule : t;
  }

  /** the rules the server also enforces (R7): both texts 1..1000, only the template's own variables */
  protected localRules(t: MessageTemplate): string[] {
    const r: string[] = [];
    const ar = this.bodyAr().trim(), en = this.bodyEn().trim();
    if (!ar || ar.length > TEMPLATE_MAX) r.push('bodyAr');
    if (!en || en.length > TEMPLATE_MAX) r.push('bodyEn');
    for (const v of new Set([...unknownVariables(ar, t.variables), ...unknownVariables(en, t.variables)])) r.push('unknownVariable:' + v);
    return r;
  }

  protected async save(): Promise<void> {
    const t = this.current();
    if (!t || this.saving() || !this.canEdit()) return;
    const local = this.localRules(t);
    this.errors.set(local);
    if (local.length) return;
    const body: TemplateSave = {
      bodyAr: this.bodyAr().trim(), bodyEn: this.bodyEn().trim(), emailSubjectAr: this.subjectAr().trim() || null, emailSubjectEn: this.subjectEn().trim() || null,
      whatsappTemplateName: this.waName().trim() || null, active: this.active(),
    };
    this.saving.set(true);
    try {
      const saved = await this.facade.save(t, body);
      this.fill(saved);
      this.toast.show(this.i18n.t('tpl.saved'));
    } catch (e) {
      const rules = failedRulesOf(e);
      if (rules.length) this.errors.set(rules); else this.toast.show(messagingErrorText(e, this.i18n), 5000);
    } finally { this.saving.set(false); }
  }
}
