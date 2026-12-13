import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { Quote } from '../../../domain/quotes/quote';
import { NOTE_MAX, contactErrors, validityError } from '../../../domain/quotes/followup';
import { today as todayIso } from '../../../domain/shared/dates';
import { QuotesFacade } from '../../site/quotes.facade';
import { LookupsFacade } from '../setup/setup.facade';
import { Alert, MATERIAL_UI, Modal, TPipe } from '../../../shared/ui';
import { FOLLOWUP_MESSAGES } from './quotes.followup.i18n';
import { quoteFollowErrorText } from './quotes.errors';

export type QuoteActionKind = 'contact' | 'extend' | 'lost';

const isoDay = (d: Date | null): string => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '');
const toDate = (iso: string): Date | null => (iso ? new Date(iso + 'T00:00:00') : null);

/**
 * The three small forms of the quote follow-up (spec 22): log a contact (note + next follow-up day), extend the validity, and mark the quote lost with a reason.
 * Each one validates with the same rules the server checks (domain/quotes/followup.ts), calls the facade (If-Match with the quote's version) and closes with `done`.
 */
@Component({
  selector: 'app-quote-action',
  imports: [Alert, Modal, TPipe, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `mat-form-field { inline-size: 100%; } .stack { display: grid; gap: 1rem; min-inline-size: min(26rem, 80vw); }`,
  template: `
    <app-modal [heading]="(('qfu.' + kind() + '.title') | t) + ' · ' + quote().no" size="sm" (closed)="closed.emit()">
      <form class="stack" (submit)="$event.preventDefault(); save()">
        @if (error()) { <app-alert kind="bad">{{ error() }}</app-alert> }
        @switch (kind()) {
          @case ('contact') {
            <mat-form-field>
              <mat-label>{{ 'qfu.contact.note' | t }}</mat-label>
              <textarea matInput cdkTextareaAutosize cdkAutosizeMinRows="3" [attr.maxlength]="noteMax" [value]="note()" (input)="note.set(val($event))" [disabled]="busy()"></textarea>
              <mat-hint align="end">{{ note().length }}/{{ noteMax }}</mat-hint>
            </mat-form-field>
            <mat-form-field>
              <mat-label>{{ 'qfu.contact.next' | t }}</mat-label>
              <input matInput [matDatepicker]="dpNext" [min]="minDate" [value]="nextDate()" (dateChange)="next.set(iso($event.value))" [disabled]="busy()" />
              <mat-datepicker-toggle matIconSuffix [for]="dpNext" />
              <mat-datepicker #dpNext />
              <mat-hint>{{ 'qfu.contact.nextHint' | t }}</mat-hint>
            </mat-form-field>
          }
          @case ('extend') {
            <mat-form-field>
              <mat-label>{{ 'qfu.extend.date' | t }}</mat-label>
              <input matInput [matDatepicker]="dpValid" [value]="validDate()" (dateChange)="valid.set(iso($event.value))" [disabled]="busy()" />
              <mat-datepicker-toggle matIconSuffix [for]="dpValid" />
              <mat-datepicker #dpValid />
              <mat-hint>{{ 'qfu.extend.hint' | t }}</mat-hint>
            </mat-form-field>
          }
          @case ('lost') {
            <mat-form-field>
              <mat-label>{{ 'qfu.lost.reason' | t }}</mat-label>
              <mat-select [value]="reason()" (selectionChange)="reason.set($event.value)" [disabled]="busy()">
                <mat-option value="">{{ 'qfu.lost.pick' | t }}</mat-option>
                @for (r of reasons(); track r.code) { <mat-option [value]="r.code">{{ i18n.pick(r.ar, r.en) }}</mat-option> }
              </mat-select>
            </mat-form-field>
            <mat-form-field>
              <mat-label>{{ 'qfu.lost.note' | t }}</mat-label>
              <textarea matInput cdkTextareaAutosize cdkAutosizeMinRows="2" [attr.maxlength]="noteMax" [value]="note()" (input)="note.set(val($event))" [disabled]="busy()"></textarea>
              <mat-hint align="end">{{ note().length }}/{{ noteMax }}</mat-hint>
            </mat-form-field>
          }
        }
      </form>
      <div foot>
        <button matButton="text" type="button" (click)="closed.emit()">{{ 'common.cancel' | t }}</button>
        <button matButton="filled" type="button" [class.danger]="kind() === 'lost'" [disabled]="busy()" (click)="save()">{{ ('qfu.' + kind() + '.save') | t }}</button>
      </div>
    </app-modal>`,
})
export class QuoteAction {
  readonly kind = input.required<QuoteActionKind>();
  readonly quote = input.required<Quote>();
  readonly closed = output<void>();
  readonly done = output<void>();

  protected readonly i18n = inject(I18n);
  private readonly facade = inject(QuotesFacade);
  private readonly lookups = inject(LookupsFacade);
  private readonly toast = inject(Toast);
  protected readonly noteMax = NOTE_MAX;
  protected readonly minDate = new Date();
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly note = signal('');
  protected readonly next = signal('');
  protected readonly valid = signal('');
  protected readonly reason = signal('');
  protected readonly nextDate = computed(() => toDate(this.next()));
  protected readonly validDate = computed(() => toDate(this.valid()));
  /** the active loss reasons of the admin lookups (any signed-in user may read them) */
  protected readonly reasons = computed(() => this.lookups.of('lostReason').filter((r) => r.active));

  constructor() {
    this.i18n.add(FOLLOWUP_MESSAGES);
    void this.lookups.loadAdmin().catch(() => undefined);
    queueMicrotask(() => { const q = this.quote(); this.valid.set(q.validUntil ?? ''); });
  }
  protected val(e: Event): string { return (e.target as HTMLTextAreaElement).value; }
  protected iso(d: Date | null): string { return isoDay(d); }

  /** local checks first (same rules as the server), then the command; a server refusal is shown in the dialog */
  protected async save(): Promise<void> {
    if (this.busy()) return;
    const q = this.quote();
    const now = todayIso();
    const bad: string[] = [];
    switch (this.kind()) {
      case 'contact': bad.push(...contactErrors(this.next(), this.note(), now).map((r) => this.i18n.t('qfu.err.' + r))); break;
      case 'extend': if (validityError(this.valid(), q.createdAt)) bad.push(this.i18n.t('qfu.err.validUntil')); break;
      case 'lost': if (!this.reason()) bad.push(this.i18n.t('qfu.err.reason')); if (this.note().trim().length > NOTE_MAX) bad.push(this.i18n.t('qfu.err.note')); break;
    }
    if (bad.length) { this.error.set(bad.join(' · ')); return; }
    this.busy.set(true); this.error.set('');
    try {
      switch (this.kind()) {
        case 'contact': await this.facade.logContact(q.id, this.note(), this.next()); this.toast.show(this.i18n.t('qfu.contacted')); break;
        case 'extend': await this.facade.updateFollowUp(q.id, { validUntil: this.valid() }); this.toast.show(this.i18n.t('qfu.extended')); break;
        case 'lost': await this.facade.setStatus(q.id, 'lost', { reason: this.reason(), note: this.note() }); this.toast.show(this.i18n.t('qfu.markedLost')); break;
      }
      this.done.emit();
    } catch (e) { this.error.set(quoteFollowErrorText(e, this.i18n)); } finally { this.busy.set(false); }
  }
}
