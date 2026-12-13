import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal, OnInit } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { debounced } from '../../../data/server-pager';
import { ProjectsApi } from '../../../data/http/projects.api';
import { Project, ProjectDraft, ProjectDraftError, validateProjectDraft } from '../../../domain/projects/project';
import { Alert, MATERIAL_UI, Modal, TPipe } from '../../../shared/ui';
import { CustomersFacade } from '../customers/customers.facade';
import { dateOf, isoOfDate } from '../orders/order-ui';
import { ProjectsFacade } from './projects.facade';

/** New / edit project modal. The rules are in domain/projects/project.ts; the server decides again. */
@Component({
  selector: 'app-project-form',
  imports: [Alert, Modal, TPipe, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [heading]="(project() ? 'projects.form.editTitle' : 'projects.form.newTitle') | t" [wide]="true" (closed)="closed.emit()">
      <form class="stack" (submit)="$event.preventDefault(); submit()" id="project-form">
        <div class="grid2">
          <mat-form-field>
            <mat-label>{{ 'projects.form.customer' | t }}</mat-label>
            <input matInput type="text" autocomplete="off" [value]="custText()" (input)="onCustomerInput(val($event))" [matAutocomplete]="cust" [placeholder]="'projects.form.pickCustomer' | t" />
            <mat-autocomplete #cust="matAutocomplete" [displayWith]="customerLabel" (optionSelected)="pickCustomer($event.option.value)">
              @for (c of custOptions(); track c.id) { <mat-option [value]="c.id">{{ c.name }}</mat-option> }
            </mat-autocomplete>
          </mat-form-field>
          <mat-form-field>
            <mat-label>{{ 'projects.form.name' | t }}</mat-label>
            <input matInput type="text" [value]="name()" (input)="name.set(val($event))" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>{{ 'projects.form.site' | t }}</mat-label>
            <input matInput type="text" [value]="site()" (input)="site.set(val($event))" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>{{ 'projects.form.expected' | t }}</mat-label>
            <input matInput [matDatepicker]="dp" [value]="expectedObj()" (dateChange)="expected.set(isoOf($event.value))" />
            <mat-datepicker-toggle matIconSuffix [for]="dp" />
            <mat-datepicker #dp />
          </mat-form-field>
          <mat-form-field>
            <mat-label>{{ 'projects.form.retention' | t }}</mat-label>
            <input matInput type="number" min="0" max="20" step="0.5" [value]="retention()" (input)="retention.set(val($event))" />
            <mat-hint>{{ 'projects.form.retentionHint' | t }}</mat-hint>
          </mat-form-field>
          <mat-form-field>
            <mat-label>{{ 'projects.form.months' | t }}</mat-label>
            <input matInput type="number" min="0" max="36" step="1" [value]="months()" (input)="months.set(val($event))" />
          </mat-form-field>
        </div>
        <mat-form-field>
          <mat-label>{{ 'projects.form.notes' | t }}</mat-label>
          <textarea matInput cdkTextareaAutosize [value]="notes()" (input)="notes.set(val($event))"></textarea>
        </mat-form-field>
        @if (serverError(); as e) { <app-alert kind="bad">{{ e }}</app-alert> }
        @if (errors().length && tried()) {
          <app-alert kind="bad">@for (e of errors(); track e) { <span class="blk">{{ 'projects.err.' + e | t }}</span> }</app-alert>
        }
      </form>
      <ng-container foot>
        <button matButton="outlined" type="button" (click)="closed.emit()">{{ 'common.cancel' | t }}</button>
        <button matButton="filled" type="submit" form="project-form" [disabled]="saving()">{{ 'common.save' | t }}</button>
      </ng-container>
    </app-modal>`,
  styles: `.blk { display: block; }`,
})
export class ProjectForm implements OnInit {
  readonly project = input<Project>();
  /** a new project for this customer (opened from a customer page) */
  readonly customerId = input<string>();
  readonly closed = output<void>();
  readonly saved = output<Project>();

  private readonly api = inject(ProjectsApi);
  private readonly facade = inject(ProjectsFacade);
  private readonly customers = inject(CustomersFacade);
  private readonly toast = inject(Toast);
  private readonly i18n = inject(I18n);

  protected readonly custId = signal('');
  protected readonly custOptions = signal<{ id: string; name: string }[]>([]);
  protected readonly custText = signal('');
  private readonly custNames = new Map<string, string>();
  protected readonly customerLabel = (id: string): string => this.custNames.get(id) ?? this.customers.byId(id)?.name ?? '';
  private readonly searchCustomers = debounced((q: string) => { void this.loadCustomers(q); }, 300);
  private custSeq = 0;
  protected readonly name = signal('');
  protected readonly site = signal('');
  protected readonly expected = signal('');
  protected readonly retention = signal('');
  protected readonly months = signal('');
  protected readonly notes = signal('');
  protected readonly tried = signal(false);
  protected readonly saving = signal(false);
  protected readonly serverError = signal<string | null>(null);
  protected readonly expectedObj = computed(() => dateOf(this.expected()));
  protected readonly isoOf = isoOfDate;
  protected readonly errors = computed<ProjectDraftError[]>(() => validateProjectDraft(this.draft()));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.searchCustomers.cancel());
    void this.loadCustomers('');
  }

  ngOnInit(): void {
    const p = this.project();
    const preset = this.customerId();
    if (p) {
      this.custId.set(p.customerId); this.custText.set(p.customerName); this.custNames.set(p.customerId, p.customerName);
      this.name.set(p.name); this.site.set(p.site); this.expected.set(p.expectedHandover ?? ''); this.notes.set(p.notes ?? '');
      this.retention.set(p.retention ? String(p.retention.percent) : ''); this.months.set(p.retention ? String(p.retention.months) : '');
    } else if (preset) {
      this.custId.set(preset); this.custText.set(this.customers.byId(preset)?.name ?? '');
    }
    void this.loadCustomers('');
  }

  private async loadCustomers(q: string): Promise<void> {
    const n = ++this.custSeq;
    try {
      const r = await this.customers.options(q, this.custId() || undefined);
      if (n !== this.custSeq) return;
      for (const c of r) this.custNames.set(c.id, c.name);
      this.custOptions.set(r);
    } catch { /* keep the options shown */ }
  }
  protected onCustomerInput(text: string): void {
    this.custText.set(text);
    if (!text.trim()) this.custId.set('');
    this.searchCustomers(text);
  }
  protected pickCustomer(id: string): void { this.custId.set(id); this.custText.set(this.customerLabel(id)); }
  protected val(e: Event): string { return (e.target as HTMLInputElement | HTMLTextAreaElement).value; }

  private num(v: string): number | null { return v.trim() === '' ? null : Number(v); }
  private draft(): ProjectDraft {
    return {
      customerId: this.custId(), name: this.name(), site: this.site(), retentionPercent: this.num(this.retention()), retentionMonths: this.num(this.months()),
      expectedHandover: this.expected() || null, notes: this.notes(),
    };
  }

  protected async submit(): Promise<void> {
    this.tried.set(true);
    if (this.errors().length || this.saving()) return;
    this.saving.set(true);
    this.serverError.set(null);
    const existing = this.project();
    try {
      const p = existing ? await this.api.update(existing, this.draft()) : await this.api.create(this.draft());
      this.toast.show(this.i18n.t(existing ? 'projects.updated' : 'projects.created', { no: p.no }));
      void this.facade.refresh();
      this.saved.emit(p);
    } catch (e) {
      this.serverError.set(this.facade.errorText(e));
      if (existing) void this.facade.refresh();
    } finally { this.saving.set(false); }
  }
}
