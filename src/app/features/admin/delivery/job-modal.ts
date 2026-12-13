import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { TextFieldModule } from '@angular/cdk/text-field';
import { Alert, MATERIAL_UI, Modal, TPipe } from '../../../shared/ui';
import { I18n } from '../../../core/i18n/i18n.service';
import { JOB_STATUSES, Job, JobKind, JobStatus, JobWindow, Team, completionStage } from '../../../domain/delivery/delivery';
import { STAGES } from '../../../domain/orders/order';
import { permChecker } from '../../../core/auth/can';
import { Attachment, signatureRequired } from '../../../domain/files/files';
import { Attachments } from '../shared/attachments/attachments';
import { registerFilesI18n } from '../shared/attachments/attachments.i18n';
import { SettingsFacade } from '../setup/setup.facade';

export interface OrderOption { id: string; label: string; site: string; kind: JobKind; }

@Component({
  selector: 'app-job-modal',
  imports: [...MATERIAL_UI, TextFieldModule, Alert, Attachments, Modal, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [heading]="(isNew() ? 'delivery.newJob' : 'delivery.editJob') | t" (closed)="closed.emit()">
      @if (options().length === 0) { <app-alert kind="info">{{ 'delivery.noOrders' | t }}</app-alert> }
      <div class="grid2">
        <mat-form-field class="span2"><mat-label>{{ 'delivery.order' | t }}</mat-label>
          <mat-select [value]="orderId()" (selectionChange)="pickOrder($event.value)">
            <mat-option value="">{{ 'delivery.pickOrder' | t }}</mat-option>
            @for (o of options(); track o.id) { <mat-option [value]="o.id">{{ o.label }}</mat-option> }
          </mat-select></mat-form-field>
        <mat-form-field><mat-label>{{ 'delivery.jobKind' | t }}</mat-label>
          <mat-select [value]="kind()" (selectionChange)="setKind($event.value)">
            <mat-option value="delivery">{{ 'delivery.kind.delivery' | t }}</mat-option>
            <mat-option value="installation">{{ 'delivery.kind.installation' | t }}</mat-option>
          </mat-select></mat-form-field>
        <mat-form-field><mat-label>{{ 'delivery.team' | t }}</mat-label>
          <mat-select [value]="teamId()" (selectionChange)="teamId.set($event.value)">
            @for (t of kindTeams(); track t.id) { <mat-option [value]="t.id">{{ teamName(t) }}</mat-option> }
          </mat-select></mat-form-field>
        <mat-form-field><mat-label>{{ 'delivery.date' | t }}</mat-label>
          <input matInput [matDatepicker]="dp" [value]="dateObj()" (dateChange)="setDate($event.value)" />
          <mat-datepicker-toggle matIconSuffix [for]="dp" /><mat-datepicker #dp /></mat-form-field>
        <mat-form-field><mat-label>{{ 'delivery.window' | t }}</mat-label>
          <mat-select [value]="window()" (selectionChange)="window.set($event.value)">
            <mat-option value="am">{{ 'delivery.window.am' | t }}</mat-option>
            <mat-option value="pm">{{ 'delivery.window.pm' | t }}</mat-option>
          </mat-select></mat-form-field>
        <mat-form-field class="span2"><mat-label>{{ 'delivery.address' | t }}</mat-label>
          <input matInput [value]="address()" (input)="address.set($any($event.target).value)" /></mat-form-field>
        <mat-form-field class="span2"><mat-label>{{ 'delivery.notes' | t }}</mat-label>
          <textarea matInput cdkTextareaAutosize cdkAutosizeMinRows="2" [value]="notes()" (input)="notes.set($any($event.target).value)"></textarea></mat-form-field>
        @if (!isNew()) {
          <div class="field span2">{{ 'delivery.status' | t }}
            <mat-button-toggle-group [disabled]="!can('delivery.edit')" [value]="status()" (change)="status.set($event.value)" hideSingleSelectionIndicator [attr.aria-label]="'delivery.status' | t">
              @for (s of statuses; track s) { <mat-button-toggle [value]="s">{{ 'delivery.status.' + s | t }}</mat-button-toggle> }
            </mat-button-toggle-group>
            @if (status() === 'done') { <small class="muted">{{ 'delivery.completeHint' | t: { stage: doneStage() } }}</small> }
          </div>
        }
      </div>
      @if (!isNew()) {
        <app-attachments ownerType="job" [ownerId]="job().id" [kinds]="['photo', 'signature']" [heading]="'files.title' | t" (changed)="files.set($event)" />
        @if (needsSignature() && status() === 'done' && !customerSigned()) { <app-alert kind="warn">{{ 'files.signatureNeeded' | t }}</app-alert> }
        @else if (needsSignature()) { <small class="muted">{{ (customerSigned() ? 'files.customerSigned' : 'files.customerNotSigned') | t }}</small> }
      }
      @if (error()) { <app-alert kind="bad">{{ error() | t }}</app-alert> }
      <ng-container foot>
        @if (!isNew()) { @if (can('delivery.delete')) { <button matButton="outlined" class="danger" type="button" (click)="removed.emit()">{{ 'common.delete' | t }}</button> } }
        <span class="grow"></span>
        @if (orderId()) {
          <button matButton="outlined" type="button" (click)="preview.emit(orderId())"><mat-icon svgIcon="cube" /> {{ 'door3d.previewInstall' | t }}</button>
        }
        <button matButton="text" type="button" (click)="closed.emit()">{{ 'common.cancel' | t }}</button>
        <button matButton="filled" type="button" (click)="submit()">{{ 'common.save' | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class JobModal implements OnInit {
  constructor() { registerFilesI18n(); }
  protected readonly can = permChecker();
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
  private readonly settings = inject(SettingsFacade);
  protected readonly statuses = JOB_STATUSES;
  /** the job's attachments as the gallery last reported them (part 15): the customer signature the settings may ask for */
  protected readonly files = signal<Attachment[]>([]);
  protected readonly customerSigned = computed(() => this.files().some((a) => a.kind === 'signature' && a.signer?.role === 'customer'));
  protected readonly needsSignature = computed(() => signatureRequired(this.settings.byId('main')?.files, this.kind()));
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
  protected readonly dateObj = computed(() => { const [y, m, d] = this.date().split('-').map(Number); return y && m && d ? new Date(y, m - 1, d) : null; });
  protected setDate(d: Date | null): void {
    this.date.set(d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '');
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
