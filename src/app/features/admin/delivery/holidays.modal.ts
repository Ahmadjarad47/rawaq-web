import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { permChecker } from '../../../core/auth/can';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { opsErrorText } from '../../../data/http/operations.errors';
import { Holiday } from '../../../domain/delivery/calendar';
import { Alert, Confirm, FDatePipe, MATERIAL_UI, Modal, TPipe } from '../../../shared/ui';
import { CalendarFacade } from './calendar.facade';
import { MESSAGES } from './calendar.i18n';

const isoDay = (d: Date | null): string => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '');

/** The public holidays of a year (part 16 R12): listed by date, added (delivery.edit) with a date and names, removed with a confirmation. They mark the calendar and never block a job. */
@Component({
  selector: 'app-holidays-modal',
  imports: [...MATERIAL_UI, Modal, Alert, TPipe, FDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .year { display: flex; align-items: center; gap: .5rem; margin-block-end: .5rem; }
    .year b { min-inline-size: 4ch; text-align: center; font-variant-numeric: tabular-nums; }
    ul { list-style: none; margin: 0 0 1rem; padding: 0; display: grid; gap: .25rem; }
    li { display: flex; align-items: center; gap: .75rem; padding: .35rem .5rem; border-radius: 10px; background: var(--line-soft); }
    li .grow { flex: 1; }
    .add { display: grid; grid-template-columns: 11rem 1fr 1fr auto; gap: .5rem; align-items: start; }
    .help { margin: 0 0 .75rem; font-size: .85rem; color: var(--mut); }
    @media (max-width: 640px) { .add { grid-template-columns: 1fr; } }
  `,
  template: `
    <app-modal [heading]="'cal.hol.title' | t" (closed)="closed.emit()">
      <p class="help">{{ 'cal.hol.sub' | t }}</p>
      <div class="year">
        <button matIconButton type="button" [attr.aria-label]="'cal.prev' | t" (click)="shift(-1)"><mat-icon svgIcon="chevron-down" style="transform: rotate(90deg)" /></button>
        <b>{{ year() }}</b>
        <button matIconButton type="button" [attr.aria-label]="'cal.next' | t" (click)="shift(1)"><mat-icon svgIcon="chevron-down" style="transform: rotate(-90deg)" /></button>
      </div>
      @if (list().length === 0) { <p class="muted">{{ 'cal.hol.none' | t }}</p> }
      <ul>
        @for (h of list(); track h.id) {
          <li>
            <b>{{ h.date | fdate }}</b>
            <span class="grow">{{ i18n.pick(h.name, h.nameEn) }}</span>
            @if (can('delivery.edit')) {
              <button matIconButton type="button" [attr.aria-label]="'common.delete' | t" (click)="remove(h)"><mat-icon svgIcon="trash" /></button>
            }
          </li>
        }
      </ul>
      @if (can('delivery.edit')) {
        <form class="add" (submit)="$event.preventDefault(); add()">
          <mat-form-field><mat-label>{{ 'cal.hol.date' | t }}</mat-label>
            <input matInput [matDatepicker]="dp" [value]="date()" (dateChange)="date.set($event.value)" />
            <mat-datepicker-toggle matIconSuffix [for]="dp" /><mat-datepicker #dp /></mat-form-field>
          <mat-form-field><mat-label>{{ 'cal.hol.name' | t }}</mat-label>
            <input matInput maxlength="80" [value]="name()" (input)="name.set(val($event))" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'cal.hol.nameEn' | t }}</mat-label>
            <input matInput maxlength="80" dir="ltr" [value]="nameEn()" (input)="nameEn.set(val($event))" /></mat-form-field>
          <button matButton="filled" type="submit" [disabled]="busy()">{{ 'cal.hol.add' | t }}</button>
        </form>
      }
      @if (error()) { <app-alert kind="bad">{{ error() }}</app-alert> }
      <ng-container foot><span class="grow"></span><button matButton="outlined" type="button" (click)="closed.emit()">{{ 'common.close' | t }}</button></ng-container>
    </app-modal>`,
})
export class HolidaysModal {
  protected readonly i18n = inject(I18n);
  private readonly f = inject(CalendarFacade);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  protected readonly can = permChecker();
  readonly closed = output();
  protected readonly year = signal(new Date().getFullYear());
  protected readonly list = signal<Holiday[]>([]);
  protected readonly date = signal<Date | null>(null);
  protected readonly name = signal('');
  protected readonly nameEn = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() { this.i18n.add(MESSAGES); void this.load(); }
  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected shift(n: number): void { this.year.update((y) => y + n); void this.load(); }
  private async load(): Promise<void> {
    try { this.list.set(await this.f.holidays(this.year())); } catch (e) { this.error.set(opsErrorText(e, this.i18n)); }
  }
  protected async add(): Promise<void> {
    const date = isoDay(this.date());
    if (!date) { this.error.set(this.i18n.t('cal.hol.errDate')); return; }
    if (!this.name().trim()) { this.error.set(this.i18n.t('cal.hol.errName')); return; }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.f.addHoliday({ date, name: this.name(), nameEn: this.nameEn() || undefined });
      this.name.set(''); this.nameEn.set(''); this.date.set(null);
      this.toast.show(this.i18n.t('common.saved'));
      if (Number(date.slice(0, 4)) !== this.year()) this.year.set(Number(date.slice(0, 4)));
      await this.load();
    } catch (e) { this.error.set(opsErrorText(e, this.i18n)); } finally { this.busy.set(false); }
  }
  protected async remove(h: Holiday): Promise<void> {
    if (!(await this.confirm.ask(this.i18n.t('cal.hol.confirmDelete', { name: this.i18n.pick(h.name, h.nameEn) })))) return;
    try { await this.f.removeHoliday(h); this.toast.show(this.i18n.t('common.deleted')); await this.load(); } catch (e) { this.error.set(opsErrorText(e, this.i18n)); await this.load(); }
  }
}
