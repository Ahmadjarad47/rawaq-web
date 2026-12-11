import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { PageEvent } from '@angular/material/paginator';
import { debounced } from '../../../data/server-pager';
import { I18n } from '../../../core/i18n/i18n.service';
import { permChecker } from '../../../core/auth/can';
import { SURVEY_STATUSES, SurveyRow, SurveyStatus } from '../../../domain/surveys/survey';
import { Alert, Empty, FDatePipe, MATERIAL_UI, PageHead, Pill, PillKind, TPipe } from '../../../shared/ui';
import { MESSAGES } from './surveys.i18n';
import { SurveysFacade } from './surveys.facade';

const KIND: Record<SurveyStatus, PillKind> = { draft: 'neutral', submitted: 'info', converted: 'ok', cancelled: 'bad' };
const isoOf = (d: Date | null): string => (d ? d.toLocaleDateString('sv-SE') : '');
const dateOf = (iso: string): Date | null => (iso ? new Date(iso + 'T00:00:00') : null);

@Component({
  selector: 'app-surveys-page',
  imports: [Alert, Empty, FDatePipe, PageHead, Pill, RouterLink, TPipe, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './surveys.page.html',
  styleUrl: './surveys.page.scss',
})
export default class SurveysPage {
  protected readonly can = permChecker();
  protected readonly i18n = inject(I18n);
  protected readonly facade = inject(SurveysFacade);
  private readonly router = inject(Router);
  protected readonly pager = this.facade.pager;
  protected readonly statuses = SURVEY_STATUSES;
  protected readonly q = signal(this.pager.query().q);
  protected readonly tab = computed(() => this.pager.query().status);
  protected readonly team = computed(() => this.pager.query().teamId);
  protected readonly from = computed(() => dateOf(this.pager.query().from));
  protected readonly to = computed(() => dateOf(this.pager.query().to));
  protected readonly cols = ['no', 'contact', 'address', 'visit', 'team', 'openings', 'doors', 'quotes', 'status'];
  protected readonly filtered = computed(() => { const f = this.pager.query(); return !!(f.teamId || f.from || f.to || f.q.trim() || f.status !== 'all'); });
  private readonly search = debounced((q: string) => { void this.pager.setQuery({ q }); }, 300);

  constructor() {
    inject(I18n).add(MESSAGES);
    inject(DestroyRef).onDestroy(() => this.search.cancel());
    void this.facade.openList();
  }

  protected kind = (s: SurveyStatus): PillKind => KIND[s];
  protected count = (t: SurveyStatus | 'all'): number => this.facade.summary()[t];
  protected setTab(v: SurveyStatus | 'all'): void { void this.pager.setQuery({ status: v }); }
  protected setQ(e: Event): void { const v = (e.target as HTMLInputElement).value; this.q.set(v); this.search(v); }
  protected setTeam(v: string): void { void this.pager.setQuery({ teamId: v }); }
  protected setFrom(d: Date | null): void { void this.pager.setQuery({ from: isoOf(d) }); }
  protected setTo(d: Date | null): void { void this.pager.setQuery({ to: isoOf(d) }); }
  protected onPage(e: PageEvent): void { void this.pager.setPage(e.pageIndex, e.pageSize); }
  protected clear(): void { this.q.set(''); void this.pager.setQuery({ status: 'all', teamId: '', from: '', to: '', q: '' }); }
  protected open(s: SurveyRow): void { void this.router.navigate(['/admin/surveys', s.id]); }
}
