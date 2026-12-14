import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { Icon } from '../../../shared/ui/icon';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { Loaded, TechData, TechSurveyRow } from '../data/tech-data';

const TONE: Record<string, string> = { draft: 'warn', submitted: 'info', converted: 'ok', cancelled: 'bad' };

/** The technician's site surveys (spec 17 R10): the ones of their teams or made by them, and the ones made offline that are not sent yet. */
@Component({
  selector: 'app-tech-surveys',
  imports: [RouterLink, Icon, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="t-top">
      <h1>{{ 'tech.surveys.title' | t }}</h1>
      <span class="grow"></span>
      <a class="t-btn small primary" routerLink="/tech/surveys/new"><app-icon name="plus" [size]="16" />{{ 'tech.surveys.new' | t }}</a>
    </div>
    @if (state(); as s) {
      @if (!s.fresh && s.at) { <p class="t-stamp"><app-icon name="cloud-off" [size]="14" />{{ 'tech.cached' | t }} · {{ 'tech.lastUpdated' | t: { t: when(s.at) } }}</p> }
      @for (r of s.value ?? []; track r.id) {
        <a class="t-card" [routerLink]="['/tech/surveys', r.id]">
          <div class="t-row between">
            <b class="mono">{{ r.local ? ('tech.surveys.local' | t) : r.no }}</b>
            <span [class]="'t-pill ' + tone(r.status)">{{ 'tech.survey.status.' + r.status | t }}</span>
          </div>
          <div class="who">{{ r.contactName || '—' }}</div>
          <div class="t-muted">{{ r.address }}</div>
          <div class="t-row t-muted meta">
            <span>{{ day(r.visitDate) }}</span>
            <span>{{ 'tech.surveys.openings' | t: { n: r.openingsCount } }}</span>
            @if (r.teamName) { <span>{{ r.teamName }}</span> }
            @if (r.pending) { <span class="t-pill warn">{{ 'tech.pending' | t }}</span> }
          </div>
        </a>
      } @empty {
        @if (s.error) { <p class="t-error">{{ (s.error.status === 0 ? 'tech.noCache' : 'tech.loadFailed') | t }}</p> }
        @else { <p class="t-empty">{{ 'tech.surveys.empty' | t }}</p> }
      }
    } @else { <p class="t-empty">{{ 'tech.loading' | t }}</p> }`,
  styles: `
    .grow { flex: 1; }
    .mono { font-variant-numeric: tabular-nums; direction: ltr; unicode-bidi: isolate; }
    .who { font-weight: 700; margin-top: 6px; }
    .meta { gap: 4px 12px; margin-top: 4px; }
  `,
})
export default class SurveysPage {
  private readonly i18n = inject(I18n);
  private readonly data = inject(TechData);
  protected readonly state = signal<Loaded<TechSurveyRow[]> | null>(null);
  /** re-read when the queue grows or shrinks, not on every replay tick */
  private readonly queued = computed(() => this.data.sync.entries().length);

  constructor() {
    effect(() => {
      this.data.sync.revision();
      this.queued();
      untracked(() => void this.reload());
    });
  }

  private async reload(): Promise<void> { this.state.set(await this.data.surveys()); }
  protected tone(s: string): string { return TONE[s] ?? ''; }
  protected day(iso: string): string { return iso ? this.i18n.date(iso, { day: '2-digit', month: 'short' }) : '—'; }
  protected when(iso: string): string { return this.i18n.date(iso, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); }
}
