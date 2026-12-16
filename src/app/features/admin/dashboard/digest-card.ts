import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { permChecker } from '../../../core/auth/can';
import { DATA_MODE } from '../../../data/data.config';
import { MessagingApi } from '../../../data/http/messaging.api';
import { Digest, DigestBlock, Severity, isInternalLink, splitLink } from '../../../domain/messaging/messaging';
import { MATERIAL_UI, Pill, PillKind, TPipe } from '../../../shared/ui';
import { MESSAGES } from '../messages/messages.i18n';

const KIND: Record<Severity, PillKind> = { info: 'info', warn: 'warn', bad: 'bad' };
const ICON: Record<Severity, string> = { info: 'info', warn: 'warn', bad: 'alert' };

/** "Today's digest": the blocks of GET /insights/digest (title, lines, link, severity colour). dashboard.view only; http builds only. Read once per visit (the server computes it on demand, so it is not tied to the live refresh). */
@Component({
  selector: 'app-digest-card',
  imports: [TPipe, Pill, RouterLink, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: block; }
    .blocks { display: grid; grid-template-columns: repeat(auto-fill, minmax(17rem, 1fr)); gap: .75rem; }
    .blk { border: 1px solid var(--line); border-inline-start-width: 4px; border-radius: 10px; padding: .75rem .9rem; display: grid; gap: .35rem; align-content: start; background: var(--card); }
    .blk.info { border-inline-start-color: var(--info); }
    .blk.warn { border-inline-start-color: var(--warn); }
    .blk.bad { border-inline-start-color: var(--bad); }
    .bh { display: flex; align-items: center; gap: .5rem; }
    .bh b { flex: 1; min-inline-size: 0; }
    .sev.info { color: var(--info); } .sev.warn { color: var(--warn); } .sev.bad { color: var(--bad); }
    ul { margin: 0; padding-inline-start: 1.1rem; display: grid; gap: .2rem; font-size: .88rem; }
    .head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem; }
  `,
  template: `
    @if (visible()) {
      <section class="page" [attr.aria-label]="'digest.title' | t">
        <div class="head">
          <h2>{{ 'digest.title' | t }} <small class="muted">{{ 'digest.sub' | t }}</small></h2>
          @if (digest(); as d) { @if (d.blocks.length) { <app-pill [kind]="kind[d.severity]">{{ 'digest.sev.' + d.severity | t }}</app-pill> } }
        </div>
        @if (failed()) {
          <p class="muted" role="status">{{ 'digest.failed' | t }}</p>
        } @else if (digest(); as d) {
          @if (!d.blocks.length) {
            <p class="muted">{{ 'digest.empty' | t }}</p>
          } @else {
            <div class="blocks">
              @for (b of blocks(); track b.code) {
                <article [class]="'blk ' + b.severity">
                  <div class="bh"><mat-icon [svgIcon]="icon[b.severity]" [class]="'sev ' + b.severity" /><b>{{ i18n.pick(b.title.ar, b.title.en) }}</b><app-pill [kind]="kind[b.severity]">{{ 'digest.sev.' + b.severity | t }}</app-pill></div>
                  @if (b.lines.length) { <ul>@for (l of b.lines; track $index) { <li>{{ i18n.pick(l.ar, l.en) }}</li> }</ul> }
                  @if (b.link && internal(b.link)) { <a matButton="text" [routerLink]="split(b.link).path" [queryParams]="split(b.link).query">{{ 'digest.openX' | t: { title: i18n.pick(b.title.ar, b.title.en) } }}</a> }
                  @else if (b.link) { <a matButton="text" [href]="b.link" target="_blank" rel="noopener">{{ 'digest.openX' | t: { title: i18n.pick(b.title.ar, b.title.en) } }}</a> }
                </article>
              }
            </div>
          }
        } @else {
          <p class="muted" role="status">{{ 'notif.loading' | t }}</p>
        }
      </section>
    }`,
})
export class DigestCard {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(MessagingApi);
  private readonly can = permChecker();
  protected readonly visible = computed(() => DATA_MODE === 'http' && this.can('dashboard.view'));
  protected readonly digest = signal<Digest | null>(null);
  protected readonly failed = signal(false);
  protected readonly blocks = computed<DigestBlock[]>(() => [...(this.digest()?.blocks ?? [])].sort((a, b) => a.order - b.order));
  protected readonly kind = KIND;
  protected readonly icon = ICON;
  protected readonly internal = isInternalLink;
  protected readonly split = splitLink;

  constructor() {
    this.i18n.add(MESSAGES);
    if (!this.visible()) return;
    void this.load();
  }
  private async load(): Promise<void> {
    try { this.digest.set(await this.api.digest()); this.failed.set(false); } catch { this.failed.set(!this.digest()); }
  }
}
