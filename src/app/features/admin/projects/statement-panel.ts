import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { permChecker } from '../../../core/auth/can';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { documentErrorText } from '../../../data/http/document.service';
import { ProjectsApi } from '../../../data/http/projects.api';
import { addDays, today } from '../../../domain/shared/dates';
import { Project, Statement, StatementKind } from '../../../domain/projects/project';
import { Alert, FDatePipe, KwdPipe, MATERIAL_UI, TPipe } from '../../../shared/ui';
import { dateOf, isoOfDate } from '../orders/order-ui';
import { ProjectsFacade } from './projects.facade';
import { MESSAGES } from './projects.i18n';

/** the statement tab of a customer: period and project filters, the movements with the running balance, and the PDF / Excel buttons */
@Component({
  selector: 'app-statement-panel',
  imports: [TPipe, KwdPipe, FDatePipe, Alert, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!facade.available) {
      <p class="muted">{{ 'statement.serverOnly' | t }}</p>
    } @else {
      <div class="stack">
        <div class="toolbar">
          <mat-form-field subscriptSizing="dynamic">
            <mat-label>{{ 'statement.from' | t }}</mat-label>
            <input matInput [matDatepicker]="dpf" [value]="fromObj()" (dateChange)="from.set(isoOf($event.value))" />
            <mat-datepicker-toggle matIconSuffix [for]="dpf" /><mat-datepicker #dpf />
          </mat-form-field>
          <mat-form-field subscriptSizing="dynamic">
            <mat-label>{{ 'statement.to' | t }}</mat-label>
            <input matInput [matDatepicker]="dpt" [value]="toObj()" (dateChange)="to.set(isoOf($event.value))" />
            <mat-datepicker-toggle matIconSuffix [for]="dpt" /><mat-datepicker #dpt />
          </mat-form-field>
          <mat-form-field subscriptSizing="dynamic">
            <mat-label>{{ 'statement.project' | t }}</mat-label>
            <mat-select [value]="projectId()" (selectionChange)="projectId.set($event.value)">
              <mat-option value="">{{ 'statement.allProjects' | t }}</mat-option>
              @for (p of projects(); track p.id) { <mat-option [value]="p.id">{{ p.no }} · {{ p.name }}</mat-option> }
            </mat-select>
          </mat-form-field>
          <button matButton="filled" type="button" [disabled]="busy()" (click)="show()">{{ 'statement.show' | t }}</button>
          <span class="grow"></span>
          <button matButton="outlined" type="button" [disabled]="busy()" (click)="pdf()"><mat-icon svgIcon="file" />{{ 'statement.pdf' | t }}</button>
          @if (can('orders.export')) { <button matButton="outlined" type="button" [disabled]="busy()" (click)="xlsx()">{{ 'statement.xlsx' | t }}</button> }
        </div>
        @if (error(); as e) { <app-alert kind="bad">{{ e }}</app-alert> }
        @if (statement(); as s) {
          <div class="kpis four">
            <mat-card appearance="outlined" class="kpi"><small>{{ 'statement.invoiced' | t }}</small><strong>{{ s.summary.invoiced | kwd }}</strong></mat-card>
            <mat-card appearance="outlined" class="kpi"><small>{{ 'statement.paid' | t }}</small><strong>{{ s.summary.paid | kwd }}</strong></mat-card>
            <mat-card appearance="outlined" class="kpi"><small>{{ 'statement.retention' | t }}</small><strong>{{ s.summary.retentionHeld | kwd }}</strong></mat-card>
            <mat-card appearance="outlined" class="kpi accent"><small>{{ 'statement.dueNow' | t }}</small><strong>{{ s.summary.dueNow | kwd }}</strong></mat-card>
          </div>
          @if (s.customer.paymentTermsDays) { <small class="muted">{{ 'statement.terms' | t: { n: s.customer.paymentTermsDays } }}</small> }
          <div class="tbl">
            <table mat-table [dataSource]="s.rows">
              <ng-container matColumnDef="date"><th mat-header-cell *matHeaderCellDef>{{ 'statement.col.date' | t }}</th><td mat-cell *matCellDef="let r">{{ r.date | fdate }}</td><td mat-footer-cell *matFooterCellDef colspan="5"><b>{{ 'statement.closing' | t }}</b></td></ng-container>
              <ng-container matColumnDef="ref"><th mat-header-cell *matHeaderCellDef class="mono">{{ 'statement.col.ref' | t }}</th><td mat-cell *matCellDef="let r" class="mono">{{ r.ref }}</td></ng-container>
              <ng-container matColumnDef="desc"><th mat-header-cell *matHeaderCellDef>{{ 'statement.col.desc' | t }}</th><td mat-cell *matCellDef="let r">{{ label(r.kind) }}@if (r.orderNo) { · {{ r.orderNo }} }@if (r.phase) { <small class="muted"> · {{ r.phase }}</small> }</td></ng-container>
              <ng-container matColumnDef="debit"><th mat-header-cell *matHeaderCellDef class="num">{{ 'statement.col.debit' | t }}</th><td mat-cell *matCellDef="let r" class="num">{{ r.debit ? (r.debit | kwd) : '–' }}</td></ng-container>
              <ng-container matColumnDef="credit"><th mat-header-cell *matHeaderCellDef class="num">{{ 'statement.col.credit' | t }}</th><td mat-cell *matCellDef="let r" class="num">{{ r.credit ? (r.credit | kwd) : '–' }}</td></ng-container>
              <ng-container matColumnDef="balance"><th mat-header-cell *matHeaderCellDef class="num">{{ 'statement.col.balance' | t }}</th><td mat-cell *matCellDef="let r" class="num"><b dir="ltr">{{ r.balance | kwd }}</b></td><td mat-footer-cell *matFooterCellDef class="num"><b dir="ltr">{{ s.summary.closing | kwd }}</b></td></ng-container>
              <tr mat-header-row *matHeaderRowDef="cols"></tr>
              <tr mat-row *matRowDef="let r; columns: cols" [class.release]="r.kind === 'retention_release'"></tr>
              <tr mat-footer-row *matFooterRowDef="footCols"></tr>
            </table>
          </div>
          <p class="muted"><b>{{ 'statement.opening' | t }}:</b> <span dir="ltr">{{ s.opening | kwd }}</span></p>
          @if (!s.rows.length) { <p class="muted">{{ 'statement.noRows' | t }}</p> }
          @if (s.uninvoiced.length) {
            <h3>{{ 'statement.uninvoiced' | t }}</h3>
            <p class="muted">{{ 'statement.uninvoicedNote' | t }}</p>
            <div class="tbl">
              <table mat-table [dataSource]="s.uninvoiced">
                <ng-container matColumnDef="no"><th mat-header-cell *matHeaderCellDef class="mono">{{ 'orders.col.id' | t }}</th><td mat-cell *matCellDef="let o" class="mono">{{ o.orderNo }}</td></ng-container>
                <ng-container matColumnDef="date"><th mat-header-cell *matHeaderCellDef>{{ 'statement.col.date' | t }}</th><td mat-cell *matCellDef="let o">{{ o.orderDate | fdate }}</td></ng-container>
                <ng-container matColumnDef="phase"><th mat-header-cell *matHeaderCellDef>{{ 'orders.phase' | t }}</th><td mat-cell *matCellDef="let o">{{ o.phase || '—' }}</td></ng-container>
                <ng-container matColumnDef="total"><th mat-header-cell *matHeaderCellDef class="num">{{ 'orders.col.total' | t }}</th><td mat-cell *matCellDef="let o" class="num">{{ o.total | kwd }}</td></ng-container>
                <ng-container matColumnDef="paid"><th mat-header-cell *matHeaderCellDef class="num">{{ 'statement.paid' | t }}</th><td mat-cell *matCellDef="let o" class="num">{{ o.paid | kwd }}</td></ng-container>
                <tr mat-header-row *matHeaderRowDef="pendingCols"></tr>
                <tr mat-row *matRowDef="let o; columns: pendingCols"></tr>
              </table>
            </div>
          }
        }
      </div>
    }`,
  styles: `tr.release td { background: var(--soft, rgba(128,128,128,.12)); font-weight: 600; }`,
})
export class StatementPanel {
  readonly customerId = input.required<string>();
  protected readonly can = permChecker();
  protected readonly facade = inject(ProjectsFacade);
  private readonly api = inject(ProjectsApi);
  private readonly toast = inject(Toast);
  private readonly i18n = inject(I18n);

  protected readonly from = signal(addDays(today(), -364));
  protected readonly to = signal(today());
  protected readonly projectId = signal('');
  protected readonly projects = signal<Project[]>([]);
  protected readonly statement = signal<Statement | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly fromObj = computed(() => dateOf(this.from()));
  protected readonly toObj = computed(() => dateOf(this.to()));
  protected readonly isoOf = isoOfDate;
  protected readonly cols = ['date', 'ref', 'desc', 'debit', 'credit', 'balance'];
  protected readonly footCols = ['date', 'balance'];
  protected readonly pendingCols = ['no', 'date', 'phase', 'total', 'paid'];

  constructor() {
    this.i18n.add(MESSAGES);
    effect(() => {
      const id = this.customerId();
      untracked(() => {
        this.statement.set(null); this.projectId.set('');
        if (!this.facade.available) return;
        void this.api.list({ customerId: id }, 1, 200).then((r) => { if (id === this.customerId()) this.projects.set(r.items); }, () => this.projects.set([]));
        void this.show();
      });
    });
  }

  protected label(k: StatementKind): string { return this.i18n.t(k === 'invoice' ? 'statement.invoice' : k === 'payment' ? 'statement.payment' : 'statement.release'); }
  private query() { return { from: this.from(), to: this.to(), projectId: this.projectId() || undefined }; }

  protected async show(): Promise<void> {
    const id = this.customerId();
    this.busy.set(true); this.error.set(null);
    try { const s = await this.api.statement(id, this.query()); if (id === this.customerId()) this.statement.set(s); } catch (e) { this.error.set(this.facade.errorText(e)); } finally { this.busy.set(false); }
  }
  protected async pdf(): Promise<void> {
    this.busy.set(true);
    try { await this.api.statementPdf(this.customerId(), this.query(), this.i18n.lang()); } catch (e) { this.toast.show(documentErrorText(e, this.i18n), 4000); } finally { this.busy.set(false); }
  }
  protected async xlsx(): Promise<void> {
    this.busy.set(true);
    try { await this.api.statementXlsx(this.customerId(), this.query()); this.toast.show(this.i18n.t('documents.downloaded')); } catch (e) { this.toast.show(documentErrorText(e, this.i18n), 4000); } finally { this.busy.set(false); }
  }
}
