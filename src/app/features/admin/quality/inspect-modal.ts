import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { Alert, MATERIAL_UI, Modal, Pill, TPipe } from '../../../shared/ui';
import { I18n } from '../../../core/i18n/i18n.service';
import { newId, today } from '../../../domain/shared/dates';
import { DoorType } from '../../../domain/catalog/product';
import { Door3dModal } from '../shared/door-3d-modal';
import { Door3dRequest } from '../shared/door-3d.helpers';
import { registerDoor3dI18n } from '../shared/door-3d.i18n';
import { ChecklistItem, Inspection, OUTCOMES, Outcome, checklistFor, countDefects, suggestOutcome } from '../../../domain/quality/quality';

@Component({
  selector: 'app-inspect-modal',
  imports: [...MATERIAL_UI, Alert, Modal, TPipe, Pill, Door3dModal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .items { display: grid; gap: .5rem; max-block-size: 46vh; overflow: auto; }
    .it { border: 1px solid var(--line); border-radius: 10px; padding: .35rem .8rem; display: grid; gap: .2rem; }
    .it.fail { border-color: var(--bad); background: var(--bad-s); }
    .it .top { display: flex; align-items: center; gap: .6rem; }
    .it small { color: var(--mut); margin-inline-start: auto; }
  `,
  template: `
    <app-modal [wide]="true" [heading]="'quality.inspectTitle' | t: { id: orderNo() || orderId() }" (closed)="closeInspect()">
      @if (door(); as d) {
        <div class="row"><button matButton="outlined" type="button" (click)="view3d.set(d)"><mat-icon svgIcon="cube" /> {{ 'door3d.view' | t }}</button></div>
      }
      <mat-form-field><mat-label>{{ 'quality.inspector' | t }}</mat-label>
        <input matInput [value]="inspector()" (input)="inspector.set($any($event.target).value)" /></mat-form-field>
      <div>
        <h3>{{ 'quality.checklist' | t }}</h3>
        <div class="items">
          @for (it of items(); track it.id) {
            <div class="it" [class.fail]="!passes()[it.id]">
              <div class="top"><mat-checkbox [checked]="passes()[it.id]" (change)="toggle(it.id, $event.checked)">{{ label(it) }}</mat-checkbox>
                <small>{{ 'quality.cat.' + it.category | t }}</small></div>
              @if (!passes()[it.id]) {
                <mat-form-field subscriptSizing="dynamic"><mat-label>{{ 'quality.note' | t }}</mat-label>
                  <input matInput [value]="notes()[it.id] ?? ''" (input)="setNote(it.id, $any($event.target).value)" /></mat-form-field>
              }
            </div>
          }
        </div>
      </div>
      <div class="row">
        <span>{{ 'quality.defects' | t }}:</span> <app-pill [kind]="defects() ? 'bad' : 'ok'">{{ defects() }}</app-pill>
        <span class="grow"></span>
        <mat-button-toggle-group [value]="effective()" (change)="outcome.set($event.value)" hideSingleSelectionIndicator [attr.aria-label]="'quality.outcome' | t">
          @for (o of outcomes; track o) { <mat-button-toggle [value]="o">{{ 'quality.outcome.' + o | t }}</mat-button-toggle> }
        </mat-button-toggle-group>
      </div>
      <p class="muted">{{ 'quality.outcomeHint.' + effective() | t }}</p>
      @if (effective() === 'pass' && defects() > 0) { <app-alert kind="bad">{{ 'quality.passWithDefects' | t }}</app-alert> }
      <ng-container foot>
        <button matButton="text" type="button" (click)="closed.emit()">{{ 'common.cancel' | t }}</button>
        <button matButton="filled" type="button" [disabled]="busy() || effective() === 'pass' && defects() > 0 || !inspector().trim()" (click)="submit()">{{ 'quality.submit' | t }}</button>
      </ng-container>
    </app-modal>
    @if (view3d(); as r) {
      <app-door-3d-modal [spec]="r.spec" [heading]="r.heading" [subtitle]="r.subtitle ?? ''" [colors]="r.colors ?? null" (closed)="view3d.set(null)" />
    }`,
})
export class InspectModal implements OnInit {
  readonly orderId = input.required<string>();
  /** the order's human number for the title */
  readonly orderNo = input('');
  /** http: the checklist the server built for this order (null = derive it from the door types) */
  readonly checklist = input<ChecklistItem[] | null>(null);
  /** an inspection is being recorded */
  readonly busy = input(false);
  readonly doorTypes = input.required<DoorType[]>();
  /** the order's main door for the optional "view door in 3D" button */
  readonly door = input<Door3dRequest | null>(null);
  readonly saved = output<Inspection>();
  readonly closed = output<void>();
  private readonly i18n = inject(I18n);
  protected readonly view3d = signal<Door3dRequest | null>(null);
  protected readonly outcomes = OUTCOMES;
  protected readonly inspector = signal('');
  protected readonly passes = signal<Record<string, boolean>>({});
  protected readonly notes = signal<Record<string, string>>({});
  protected readonly outcome = signal<Outcome | null>(null);
  protected readonly items = computed<ChecklistItem[]>(() => this.checklist() ?? checklistFor(this.doorTypes()));
  private readonly results = computed(() => this.items().map((i) => ({ itemId: i.id, pass: this.passes()[i.id] !== false, note: this.notes()[i.id] })));
  protected readonly defects = computed(() => countDefects(this.results()));
  protected readonly effective = computed<Outcome>(() => this.outcome() ?? suggestOutcome(this.results()));

  constructor() { registerDoor3dI18n(); }
  /** Escape/overlay closes only the top modal while the 3D viewer is open */
  protected closeInspect(): void { if (!this.view3d()) this.closed.emit(); }

  ngOnInit(): void {
    this.passes.set(Object.fromEntries(this.items().map((i) => [i.id, true])));
    this.inspector.set(this.i18n.pick('مفتش الجودة', 'Quality inspector'));
  }
  protected label(it: ChecklistItem): string { return this.i18n.pick(it.ar, it.en); }
  protected toggle(id: string, pass: boolean): void { this.passes.update((p) => ({ ...p, [id]: pass })); }
  protected setNote(id: string, v: string): void { this.notes.update((n) => ({ ...n, [id]: v })); }
  protected submit(): void {
    if (this.effective() === 'pass' && this.defects() > 0) return;
    const results = this.results().map((r) => (r.pass || !r.note?.trim() ? { itemId: r.itemId, pass: r.pass } : { ...r, note: r.note.trim() }));
    this.saved.emit({ id: newId('qi'), orderId: this.orderId(), date: today(), inspector: this.inspector().trim(), results, outcome: this.effective(), defectsCount: this.defects() });
  }
}
