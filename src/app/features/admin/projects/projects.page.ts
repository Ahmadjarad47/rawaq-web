import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { permChecker } from '../../../core/auth/can';
import { I18n } from '../../../core/i18n/i18n.service';
import { debounced } from '../../../data/server-pager';
import { PROJECT_STATUSES, ProjectStatus, projectKpis } from '../../../domain/projects/project';
import { Empty, KwdPipe, MATERIAL_UI, PageHead, Pill, PillKind, TPipe } from '../../../shared/ui';
import { MESSAGES } from './projects.i18n';
import { ProjectForm } from './project-form';
import { ProjectsFacade } from './projects.facade';

export const PROJECT_STATUS_KIND: Record<ProjectStatus, PillKind> = { active: 'info', handed_over: 'warn', closed: 'neutral' };

@Component({
  selector: 'app-projects-page',
  imports: [PageHead, TPipe, KwdPipe, Pill, Empty, ProjectForm, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './projects.page.html',
  styles: `.blk { display: block; }`,
})
export default class ProjectsPage {
  protected readonly can = permChecker();
  private readonly router = inject(Router);
  protected readonly facade = inject(ProjectsFacade);

  protected readonly statuses: (ProjectStatus | 'all')[] = ['all', ...PROJECT_STATUSES];
  protected readonly kindOf = (s: ProjectStatus): PillKind => PROJECT_STATUS_KIND[s];
  protected readonly cols = ['no', 'name', 'customer', 'orders', 'invoiced', 'paid', 'due', 'retention', 'status'];
  protected readonly status = computed(() => this.facade.query().status ?? 'all');
  protected readonly kpis = computed(() => projectKpis(this.facade.items()));
  protected readonly filtered = computed(() => this.status() !== 'all' || !!this.facade.query().q?.trim());
  protected readonly qText = signal(this.facade.query().q ?? '');
  protected readonly creating = signal(false);
  private readonly search = debounced((q: string) => { void this.facade.setQuery({ q }); }, 300);

  constructor() {
    inject(I18n).add(MESSAGES);
    inject(DestroyRef).onDestroy(() => this.search.cancel());
    void this.facade.load();
  }

  protected setQ(e: Event): void { const v = (e.target as HTMLInputElement).value; this.qText.set(v); this.search(v); }
  protected open(id: string): void { void this.router.navigate(['/admin/projects', id]); }
}
