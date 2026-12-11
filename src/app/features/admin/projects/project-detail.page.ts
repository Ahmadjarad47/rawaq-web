import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { permChecker } from '../../../core/auth/can';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { ApiError } from '../../../data/http/api-client';
import { documentErrorText } from '../../../data/http/document.service';
import { ProjectsApi } from '../../../data/http/projects.api';
import { STAGES } from '../../../domain/orders/order';
import { today } from '../../../domain/shared/dates';
import { Project, canClose, canHandover, canReopen, canRelease, isRetentionDue } from '../../../domain/projects/project';
import { Alert, Confirm, Empty, FDatePipe, KwdPipe, MATERIAL_UI, Modal, PageHead, Pill, TPipe } from '../../../shared/ui';
import { OrderForm } from '../orders/order-form';
import { STATUS_KIND, isoOfDate, dateOf } from '../orders/order-ui';
import { ProjectForm } from './project-form';
import { ProjectsFacade } from './projects.facade';
import { MESSAGES } from './projects.i18n';
import { PROJECT_STATUS_KIND } from './projects.page';

/** `/admin/projects/:id`: totals, phases (the orders), retention with the release action, handover and close, and the statement of the project */
@Component({
  selector: 'app-project-detail-page',
  imports: [PageHead, TPipe, KwdPipe, FDatePipe, Pill, Empty, Alert, Modal, RouterLink, ProjectForm, OrderForm, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-detail.page.html',
})
export default class ProjectDetailPage {
  protected readonly can = permChecker();
  private readonly api = inject(ProjectsApi);
  private readonly facade = inject(ProjectsFacade);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18n);

  /** the route's `:id` (withComponentInputBinding) */
  readonly id = input.required<string>();

  protected readonly project = signal<Project | null>(null);
  protected readonly notFound = signal(false);
  protected readonly editing = signal(false);
  protected readonly newPhase = signal(false);
  protected readonly dialog = signal<'handover' | 'release' | null>(null);
  protected readonly dialogDate = signal(today());
  protected readonly dialogError = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly statementAvailable = this.facade.available;
  protected readonly kindOf = (s: Project['status']) => PROJECT_STATUS_KIND[s];
  protected readonly stages = STAGES;
  protected readonly dateObj = computed(() => dateOf(this.dialogDate()));
  protected readonly isoOf = isoOfDate;
  protected readonly canHandover = canHandover;
  protected readonly canClose = canClose;
  protected readonly canReopen = canReopen;
  protected readonly canRelease = canRelease;
  protected readonly isEarly = computed(() => { const p = this.project(); return !!p && !!p.retention?.dueOn && this.dialogDate() < p.retention.dueOn; });
  protected readonly cols = ['phase', 'order', 'stage', 'invoice', 'total', 'paid', 'due'];

  constructor() {
    this.i18n.add(MESSAGES);
    // read the project when it opens, and again after a live event / a command re-read the list
    effect(() => { const id = this.id(); this.facade.tick(); untracked(() => { void this.load(id); }); });
  }

  protected orderKind = (s: string) => STATUS_KIND[s as keyof typeof STATUS_KIND] ?? 'neutral';
  protected dateText = (iso: string): string => (iso ? this.i18n.date(iso) : '');
  protected moneyText = (n: number): string => this.i18n.money(n);
  protected reload(): void { void this.load(this.id()); void this.facade.refresh(); }
  protected openOrder(id: string): void { void this.router.navigate(['/admin/orders'], { queryParams: { open: id } }); }

  private async load(id: string): Promise<void> {
    if (!this.facade.available) { this.notFound.set(true); return; }
    try { this.project.set(await this.api.detail(id)); this.notFound.set(false); } catch (e) {
      if (ApiError.from(e).status === 404) { this.notFound.set(true); this.project.set(null); } else this.toast.show(this.facade.errorText(e));
    }
  }

  /** runs a command that answers the project: shows the new state, tells the list screen, and reports a refusal */
  private async run(act: () => Promise<Project>, done: string): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    try {
      this.project.set(await act());
      this.toast.show(this.i18n.t(done));
      void this.facade.load();
      return true;
    } catch (e) {
      this.toast.show(this.facade.errorText(e), 5000);
      void this.load(this.id());
      return false;
    } finally { this.busy.set(false); }
  }

  protected openHandover(): void { this.dialogDate.set(today()); this.dialogError.set(null); this.dialog.set('handover'); }
  protected openRelease(): void { this.dialogDate.set(today()); this.dialogError.set(null); this.dialog.set('release'); }
  protected async confirmDialog(): Promise<void> {
    const p = this.project(), kind = this.dialog(), on = this.dialogDate();
    if (!p || !kind) return;
    if (!on) { this.dialogError.set(this.i18n.t('projects.dateRequired')); return; }
    const ok = kind === 'handover'
      ? await this.run(() => this.api.handover(p, on), 'projects.handedOver')
      : await this.run(() => this.api.releaseRetention(p, on, !isRetentionDue(p, on)), 'projects.released');
    if (ok) this.dialog.set(null);
  }
  protected async close(p: Project): Promise<void> {
    if (await this.confirm.ask(this.i18n.t('projects.confirm.close', { no: p.no }))) await this.run(() => this.api.close(p), 'projects.closed');
  }
  protected async reopen(p: Project): Promise<void> {
    if (await this.confirm.ask(this.i18n.t('projects.confirm.reopen', { no: p.no }))) await this.run(() => this.api.reopen(p), 'projects.reopened');
  }
  protected async remove(p: Project): Promise<void> {
    if (!(await this.confirm.ask(this.i18n.t('projects.confirm.delete', { no: p.no })))) return;
    try {
      await this.api.remove(p);
      this.toast.show(this.i18n.t('projects.deleted'));
      void this.facade.load();
      void this.router.navigate(['/admin/projects']);
    } catch (e) { this.toast.show(this.facade.errorText(e), 5000); }
  }

  protected async statementPdf(p: Project): Promise<void> {
    this.busy.set(true);
    try { await this.api.statementPdf(p.customerId, { projectId: p.id }, this.i18n.lang()); } catch (e) { this.toast.show(documentErrorText(e, this.i18n), 4000); } finally { this.busy.set(false); }
  }
  protected async statementXlsx(p: Project): Promise<void> {
    this.busy.set(true);
    try { await this.api.statementXlsx(p.customerId, { projectId: p.id }); this.toast.show(this.i18n.t('documents.downloaded')); } catch (e) { this.toast.show(documentErrorText(e, this.i18n), 4000); } finally { this.busy.set(false); }
  }
}
