import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { Agenda, AgendaItem, agendaSections, agendaWithPending, statusTone } from '../../../domain/tech/tech';
import { Icon } from '../../../shared/ui/icon';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { Loaded, TechData } from '../data/tech-data';

/** "My jobs" (spec 17 R3, section 11): today, upcoming and recent jobs and service visits of the technician's teams, from the network or the saved copy. */
@Component({
  selector: 'app-tech-agenda',
  imports: [RouterLink, Icon, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="t-top">
      <h1>{{ 'tech.agenda.title' | t }}</h1>
      <span class="t-grow"></span>
      <button type="button" class="t-btn small" (click)="reload()" [disabled]="busy()"><app-icon name="refresh" [size]="16" />{{ 'tech.refresh' | t }}</button>
    </div>
    @if (state(); as s) {
      @if (!s.fresh && s.at) { <p class="t-stamp"><app-icon name="cloud-off" [size]="14" />{{ 'tech.cached' | t }} · {{ 'tech.lastUpdated' | t: { t: when(s.at) } }}</p> }
      @if (notLinked()) { <p class="t-note">{{ 'tech.notLinked' | t }}</p> }
      @if (view(); as a) {
        <input class="find" type="search" enterkeyhint="search" [value]="q()" (input)="q.set($any($event.target).value)"
               [attr.placeholder]="'tech.agenda.search' | t" [attr.aria-label]="'tech.agenda.search' | t" />
        @for (sec of sections(); track sec.key) {
          <div class="t-sec"><h2>{{ 'tech.agenda.' + sec.key | t }}</h2><span class="t-muted">{{ sec.items.length }}</span></div>
          @for (i of sec.items; track i.type + i.id) {
            <a class="t-card item" [routerLink]="link(i)" [class.dim]="i.status === 'done' || i.status === 'failed'">
              <div class="t-row between">
                <span class="t-row">
                  <span class="kind" [attr.data-kind]="i.kind">{{ 'tech.kind.' + i.kind | t }}</span>
                  <b class="mono">{{ i.ticketNo || i.orderNo }}</b>
                </span>
                <span [class]="'t-pill ' + tone(i.status)">{{ 'tech.status.' + i.status | t }}</span>
              </div>
              <div class="who">{{ i.customerName }}</div>
              <div class="t-muted addr"><app-icon name="map-pin" [size]="14" />{{ i.address }}</div>
              <div class="t-row t-muted meta">
                @if (sec.key !== 'today') { <span>{{ day(i.date) }}</span> }
                <span>{{ 'tech.window.' + i.window | t }}</span>
                @if (i.doors) { <span>{{ 'tech.agenda.doors' | t: { n: i.doors } }}</span> }
                @if (i.doorCode) { <span class="mono">{{ i.doorCode }}</span> }
                <span>{{ i18n.pick(i.teamName, i.teamNameEn ?? undefined) }}</span>
                @if (queued().has(i.type + ':' + i.id)) { <span class="t-pill warn">{{ 'tech.pending' | t }}</span> }
              </div>
            </a>
          } @empty {
            <p class="t-empty">{{ (sec.key === 'today' ? 'tech.agenda.emptyToday' : 'tech.agenda.empty') | t }}</p>
          }
        }
      } @else if (s.error) {
        <p class="t-error">{{ (s.error.status === 0 ? 'tech.noCache' : 'tech.loadFailed') | t }}</p>
      }
    } @else {
      <p class="t-empty">{{ 'tech.loading' | t }}</p>
    }`,
  styles: `
    .t-grow { flex: 1; }
    .find { inline-size: 100%; min-height: 44px; margin-block: 4px 2px; padding: 8px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--card); color: var(--ink); font: 15px var(--fb); }
    .item { padding-block: 12px; }
    .item.dim { opacity: .72; }
    .kind { font-size: 12px; font-weight: 700; padding: 1px 8px; border-radius: 6px; background: var(--info-s); color: var(--info); }
    .kind[data-kind='installation'] { background: var(--ok-s); color: var(--ok); }
    .kind[data-kind='service'] { background: var(--warn-s); color: var(--ink); }
    .mono { font-variant-numeric: tabular-nums; direction: ltr; unicode-bidi: isolate; }
    .who { font-weight: 700; margin-top: 6px; }
    .addr { display: flex; gap: 4px; align-items: center; }
    .meta { margin-top: 4px; gap: 4px 12px; }
  `,
})
export default class AgendaPage {
  protected readonly i18n = inject(I18n);
  private readonly data = inject(TechData);
  protected readonly state = signal<Loaded<Agenda> | null>(null);
  protected readonly busy = signal(false);
  protected readonly view = computed(() => {
    const a = this.state()?.value;
    return a ? agendaWithPending(a, this.data.sync.entries()) : null;
  });
  /** a quick filter over the loaded jobs (customer, order / ticket number, address, door code) */
  protected readonly q = signal('');
  protected readonly sections = computed(() => {
    const v = this.view();
    if (!v) return [];
    const q = this.q().trim().toLowerCase();
    const all = agendaSections(v);
    if (!q) return all;
    const hit = (i: AgendaItem): boolean =>
      [i.customerName, i.orderNo, i.ticketNo, i.address, i.doorCode].some((x) => !!x && String(x).toLowerCase().includes(q));
    return all.map((s) => ({ ...s, items: s.items.filter(hit) }));
  });
  protected readonly queued = computed(() => new Set(this.data.sync.entries().map((e) => e.target)));
  protected readonly notLinked = computed(() => this.data.me()?.teams.length === 0);
  protected readonly tone = statusTone;

  constructor() {
    // read again after the queue sent something (the server's answer is the truth)
    effect(() => { this.data.sync.revision(); untracked(() => void this.reload()); });
  }

  protected async reload(): Promise<void> {
    this.busy.set(true);
    try { this.state.set(await this.data.agenda()); } finally { this.busy.set(false); }
  }

  protected link(i: AgendaItem): string[] { return [i.type === 'job' ? '/tech/jobs' : '/tech/visits', i.id]; }
  protected day(iso: string): string { return this.i18n.date(iso, { weekday: 'short', day: '2-digit', month: 'short' }); }
  protected when(iso: string): string { return this.i18n.date(iso, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); }
}
