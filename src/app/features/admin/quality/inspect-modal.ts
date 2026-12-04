import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { Icon, Modal, Pill, TPipe } from '../../../shared/ui';
import { I18n } from '../../../core/i18n/i18n.service';
import { newId, today } from '../../../domain/shared/dates';
import { DoorType } from '../../../domain/catalog/product';
import { Door3dModal } from '../shared/door-3d-modal';
import { Door3dRequest } from '../shared/door-3d.helpers';
import { registerDoor3dI18n } from '../shared/door-3d.i18n';
import { ChecklistItem, Inspection, OUTCOMES, Outcome, checklistFor, countDefects, suggestOutcome } from '../../../domain/quality/quality';

@Component({
  selector: 'app-inspect-modal',
  imports: [Modal, TPipe, Pill, Icon, Door3dModal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .items { display: grid; gap: .5rem; max-block-size: 46vh; overflow: auto; }
    .it { border: 1px solid var(--line); border-radius: 10px; padding: .55rem .8rem; display: grid; gap: .45rem; }
    .it.fail { border-color: var(--bad); background: var(--bad-s); }
    .it label { display: flex; align-items: center; gap: .6rem; }
    .it small { color: var(--mut); margin-inline-start: auto; }
  `,
  template: `
    <app-modal [wide]="true" [heading]="'quality.inspectTitle' | t: { id: orderId() }" (closed)="closeInspect()">
      @if (door(); as d) {
        <div class="row"><button class="btn sm" type="button" (click)="view3d.set(d)"><app-icon name="cube" [size]="16" /> {{ 'door3d.view' | t }}</button></div>
      }
      <label class="field">{{ 'quality.inspector' | t }}
        <input [value]="inspector()" (input)="inspector.set($any($event.target).value)" /></label>
      <div>
        <h3>{{ 'quality.checklist' | t }}</h3>
        <div class="items">
          @for (it of items(); track it.id) {
            <div class="it" [class.fail]="!passes()[it.id]">
              <label><input type="checkbox" [checked]="passes()[it.id]" (change)="toggle(it.id, $any($event.target).checked)" />
                <span>{{ label(it) }}</span><small>{{ 'quality.cat.' + it.category | t }}</small></label>
              @if (!passes()[it.id]) {
                <input [placeholder]="'quality.note' | t" [attr.aria-label]="'quality.note' | t" [value]="notes()[it.id] ?? ''" (input)="setNote(it.id, $any($event.target).value)" />
              }
            </div>
          }
        </div>
      </div>
      <div class="row">
        <span>{{ 'quality.defects' | t }}:</span> <app-pill [kind]="defects() ? 'bad' : 'ok'">{{ defects() }}</app-pill>
        <span class="grow"></span>
        <div class="seg" role="group" [attr.aria-label]="'quality.outcome' | t">
          @for (o of outcomes; track o) {
            <button type="button" [class.on]="effective() === o" (click)="outcome.set(o)">{{ 'quality.outcome.' + o | t }}</button>
          }
        </div>
      </div>
      <p class="muted">{{ 'quality.outcomeHint.' + effective() | t }}</p>
      @if (effective() === 'pass' && defects() > 0) { <p class="alert bad">{{ 'quality.passWithDefects' | t }}</p> }
      <ng-container foot>
        <button class="btn ghost" type="button" (click)="closed.emit()">{{ 'common.cancel' | t }}</button>
        <button class="btn primary" type="button" [disabled]="effective() === 'pass' && defects() > 0 || !inspector().trim()" (click)="submit()">{{ 'quality.submit' | t }}</button>
      </ng-container>
    </app-modal>
    @if (view3d(); as r) {
      <app-door-3d-modal [spec]="r.spec" [heading]="r.heading" [subtitle]="r.subtitle ?? ''" [colors]="r.colors ?? null" (closed)="view3d.set(null)" />
    }`,
})
export class InspectModal implements OnInit {
  readonly orderId = input.required<string>();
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
  protected readonly items = computed<ChecklistItem[]>(() => checklistFor(this.doorTypes()));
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
