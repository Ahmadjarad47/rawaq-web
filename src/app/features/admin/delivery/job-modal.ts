import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { Icon, Modal, TPipe } from '../../../shared/ui';
import { I18n } from '../../../core/i18n/i18n.service';
import { JOB_STATUSES, Job, JobKind, JobStatus, JobWindow, Team, completionStage } from '../../../domain/delivery/delivery';
import { STAGES } from '../../../domain/orders/order';

export interface OrderOption { id: string; label: string; site: string; kind: JobKind; }

@Component({
  selector: 'app-job-modal',
  imports: [Modal, TPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [heading]="(isNew() ? 'delivery.newJob' : 'delivery.editJob') | t" (closed)="closed.emit()">
      @if (options().length === 0) { <p class="alert">{{ 'delivery.noOrders' | t }}</p> }
      <div class="grid2">
        <label class="field span2">{{ 'delivery.order' | t }}
          <select [value]="orderId()" (change)="pickOrder($any($event.target).value)">
            <option value="" [selected]="!orderId()">{{ 'delivery.pickOrder' | t }}</option>
            @for (o of options(); track o.id) { <option [value]="o.id" [selected]="o.id === orderId()">{{ o.label }}</option> }
          </select></label>
        <label class="field">{{ 'delivery.jobKind' | t }}
          <select [value]="kind()" (change)="setKind($any($event.target).value)">
            <option value="delivery" [selected]="kind() === 'delivery'">{{ 'delivery.kind.delivery' | t }}</option>
            <option value="installation" [selected]="kind() === 'installation'">{{ 'delivery.kind.installation' | t }}</option>
          </select></label>
        <label class="field">{{ 'delivery.team' | t }}
          <select [value]="teamId()" (change)="teamId.set($any($event.target).value)">
            @for (t of kindTeams(); track t.id) { <option [value]="t.id" [selected]="t.id === teamId()">{{ teamName(t) }}</option> }
          </select></label>
        <label class="field">{{ 'delivery.date' | t }}
          <input type="date" [value]="date()" (input)="date.set($any($event.target).value)" /></label>
        <label class="field">{{ 'delivery.window' | t }}
          <select [value]="window()" (change)="window.set($any($event.target).value)">
            <option value="am" [selected]="window() === 'am'">{{ 'delivery.window.am' | t }}</option>
            <option value="pm" [selected]="window() === 'pm'">{{ 'delivery.window.pm' | t }}</option>
          </select></label>
        <label class="field span2">{{ 'delivery.address' | t }}
          <input [value]="address()" (input)="address.set($any($event.target).value)" /></label>
        <label class="field span2">{{ 'delivery.notes' | t }}
          <textarea rows="2" [value]="notes()" (input)="notes.set($any($event.target).value)"></textarea></label>
        @if (!isNew()) {
          <div class="field span2">{{ 'delivery.status' | t }}
            <div class="seg">
              @for (s of statuses; track s) { <button type="button" [class.on]="status() === s" (click)="status.set(s)">{{ 'delivery.status.' + s | t }}</button> }
            </div>
            @if (status() === 'done') { <small class="muted">{{ 'delivery.completeHint' | t: { stage: doneStage() } }}</small> }
          </div>
        }
      </div>
      @if (error()) { <p class="alert bad">{{ error() | t }}</p> }
      <ng-container foot>
        @if (!isNew()) { <button class="btn danger" type="button" (click)="removed.emit()">{{ 'common.delete' | t }}</button> }
        <span class="grow"></span>
        @if (orderId()) {
          <button class="btn" type="button" (click)="preview.emit(orderId())"><app-icon name="cube" [size]="16" /> {{ 'door3d.previewInstall' | t }}</button>
        }
        <button class="btn ghost" type="button" (click)="closed.emit()">{{ 'common.cancel' | t }}</button>
        <button class="btn primary" type="button" (click)="submit()">{{ 'common.save' | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class JobModal implements OnInit {
  readonly job = input.required<Job>();
  readonly isNew = input(true);
  readonly options = input.required<OrderOption[]>();
  readonly teams = input.required<Team[]>();
  readonly saved = output<Job>();
  readonly removed = output<void>();
  readonly closed = output<void>();
  /** asks the page to open the 3D installation preview for this order */
  readonly preview = output<string>();
  private readonly i18n = inject(I18n);
  protected readonly statuses = JOB_STATUSES;
  protected readonly orderId = signal('');
  protected readonly kind = signal<JobKind>('delivery');
  protected readonly teamId = signal('');
  protected readonly date = signal('');
  protected readonly window = signal<JobWindow>('am');
  protected readonly address = signal('');
  protected readonly notes = signal('');
  protected readonly status = signal<JobStatus>('planned');
  protected readonly error = signal('');
  protected readonly kindTeams = computed(() => this.teams().filter((t) => t.kind === this.kind()));
  protected readonly doneStage = computed(() => this.i18n.t('stage.' + STAGES[completionStage(this.kind())]));

  ngOnInit(): void {
    const j = this.job();
    this.orderId.set(j.orderId); this.kind.set(j.kind); this.teamId.set(j.teamId); this.date.set(j.date);
    this.window.set(j.window); this.address.set(j.address); this.notes.set(j.notes ?? ''); this.status.set(j.status);
    this.ensureTeam();
  }
  protected teamName(t: Team): string { return this.i18n.pick(t.name, t.nameEn); }
  private ensureTeam(): void {
    if (!this.kindTeams().some((t) => t.id === this.teamId())) this.teamId.set(this.kindTeams()[0]?.id ?? '');
  }
  protected setKind(k: JobKind): void { this.kind.set(k); this.ensureTeam(); }
  protected pickOrder(id: string): void {
    this.orderId.set(id);
    const o = this.options().find((x) => x.id === id);
    if (o) { this.address.set(o.site); this.setKind(o.kind); }
  }
  protected submit(): void {
    const err = !this.orderId() ? 'delivery.errOrder' : !this.teamId() ? 'delivery.errTeam' : !this.date() ? 'delivery.errDate' : !this.address().trim() ? 'delivery.errAddress' : '';
    this.error.set(err);
    if (err) return;
    this.saved.emit({
      ...this.job(), orderId: this.orderId(), kind: this.kind(), teamId: this.teamId(), date: this.date(), window: this.window(),
      status: this.status(), address: this.address().trim(), notes: this.notes().trim() || undefined,
    });
  }
}
