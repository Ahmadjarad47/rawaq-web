import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { AppNotification, Severity, isInternalLink, relativeTime } from '../../../domain/messaging/messaging';
import { MATERIAL_UI, TPipe } from '../../../shared/ui';
import { NotificationsFacade } from './notifications.facade';

const SEVERITY_ICON: Record<Severity, string> = { info: 'info', warn: 'warn', bad: 'alert' };

/** The top-bar bell: unread badge (99+), the latest 10 in a menu, click opens the link and marks read. Live through NotificationsFacade (SSE). */
@Component({
  selector: 'app-notification-bell',
  imports: [TPipe, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: inline-flex; }
    .bell { position: relative; }
    .badge {
      position: absolute; inset-block-start: 2px; inset-inline-end: 0; min-inline-size: 18px; block-size: 18px; padding-inline: 4px; border-radius: 99px;
      background: var(--bad); color: #fff; font: 700 .68rem/18px var(--fh); text-align: center;
    }
    .wrap { inline-size: min(380px, 92vw); }
    .nh { display: flex; align-items: center; justify-content: space-between; gap: .5rem; padding: .35rem 1rem .35rem .5rem; border-block-end: 1px solid var(--line); }
    :host-context([dir=rtl]) .nh { padding: .35rem .5rem .35rem 1rem; }
    .list { max-block-size: 60vh; overflow-y: auto; }
    .ni { block-size: auto; min-block-size: 0; padding-block: .55rem; align-items: flex-start; }
    .ni ::ng-deep .mat-mdc-menu-item-text { display: flex; gap: .65rem; align-items: flex-start; white-space: normal; inline-size: 100%; }
    .ni.unread { background: color-mix(in srgb, var(--brass) 8%, transparent); }
    .sev { flex: none; margin-block-start: 2px; }
    .sev.info { color: var(--info); }
    .sev.warn { color: var(--warn); }
    .sev.bad { color: var(--bad); }
    .nt { display: grid; gap: .15rem; min-inline-size: 0; flex: 1; text-align: start; }
    .nt b { font-weight: 600; font-size: .88rem; line-height: 1.4; }
    .nt small { color: var(--mut); font-size: .78rem; line-height: 1.4; }
    .nt time { color: var(--mut); font-size: .72rem; }
    .dot { flex: none; inline-size: 9px; block-size: 9px; border-radius: 50%; background: var(--brass); margin-block-start: 6px; }
    .none { padding: 1.4rem 1rem; text-align: center; margin: 0; }
  `,
  template: `
    @if (facade.enabled) {
      <button matIconButton type="button" class="bell" [matMenuTriggerFor]="menu" (menuOpened)="facade.loadList()" [attr.aria-label]="'notif.title' | t">
        <mat-icon svgIcon="bell" />
        @if (facade.badge(); as b) { <span class="badge" aria-hidden="true">{{ b }}</span> }
        @if (facade.count() > 0) { <span class="sr-only">{{ 'notif.unread' | t: { n: facade.count() } }}</span> }
      </button>
      <mat-menu #menu="matMenu" xPosition="before">
        <div class="wrap">
          <div class="nh" (click)="$event.stopPropagation()" (keydown)="$event.stopPropagation()" tabindex="-1">
            <b>{{ 'notif.title' | t }}</b>
            <button matButton="text" type="button" [disabled]="!facade.count()" (click)="facade.markAllRead()">{{ 'notif.markAll' | t }}</button>
          </div>
          <div class="list">
            @for (n of facade.items(); track n.id) {
              <button mat-menu-item type="button" class="ni" [class.unread]="!n.read" (click)="open(n)">
                <mat-icon [svgIcon]="icon[n.severity]" [class]="'sev ' + n.severity" [attr.aria-label]="'notif.sev.' + n.severity | t" />
                <span class="nt">
                  <b>{{ i18n.pick(n.title.ar, n.title.en) }}</b>
                  @if (i18n.pick(n.body.ar, n.body.en); as body) { <small>{{ body }}</small> }
                  <time [attr.datetime]="n.createdAt">{{ when(n) }}</time>
                </span>
                @if (!n.read) { <span class="dot" aria-hidden="true"></span> }
              </button>
            } @empty {
              <p class="muted none" role="status">{{ (facade.loading() ? 'notif.loading' : 'notif.empty') | t }}</p>
            }
          </div>
        </div>
      </mat-menu>
    }`,
})
export class NotificationBell {
  protected readonly facade = inject(NotificationsFacade);
  protected readonly i18n = inject(I18n);
  private readonly router = inject(Router);
  protected readonly icon = SEVERITY_ICON;

  protected when(n: AppNotification): string { return relativeTime(n.createdAt, Date.now(), this.i18n.locale()); }

  /** marks read, then follows the link (in-app path through the router, absolute URL in a new tab) */
  protected async open(n: AppNotification): Promise<void> {
    void this.facade.markRead(n);
    if (!n.link) return;
    if (isInternalLink(n.link)) await this.router.navigateByUrl(n.link);
    else window.open(n.link, '_blank', 'noopener');
  }
}
