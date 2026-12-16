import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { AppNotification, Severity, isInternalLink, relativeTime } from '../../../domain/messaging/messaging';
import { MATERIAL_UI, TPipe } from '../../../shared/ui';
import { NotificationsFacade } from './notifications.facade';

const SEVERITY_ICON: Record<Severity, string> = { info: 'info', warn: 'warn', bad: 'alert' };

/** The top-bar bell: unread badge (99+), the latest 10 in a menu, click opens the link and marks read. Live through NotificationsFacade (SSE). */
/** an absolute link opens in a new tab only over https (never javascript:, data:, http: or a relative trick) */
export const isSafeExternal = (link: string): boolean => {
  try { return new URL(link).protocol === 'https:'; } catch { return false; }
};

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
    .wrap { display: grid; }
    .nh { display: flex; align-items: center; gap: .55rem; padding: .8rem 1rem .7rem; border-block-end: 1px solid var(--line); }
    .nh b { font: 700 .98rem/1.3 var(--fh); }
    .ncount { min-inline-size: 22px; block-size: 22px; padding-inline: 7px; border-radius: 99px; background: color-mix(in srgb, var(--bad) 14%, transparent); color: var(--bad); font: 700 .72rem/22px var(--fh); text-align: center; }
    .nh .grow { flex: 1; }
    .all { border: 0; background: none; padding: .3rem .5rem; border-radius: 8px; color: var(--brass); font: 600 .78rem var(--fh); cursor: pointer; white-space: nowrap; }
    .all:hover:not(:disabled) { background: color-mix(in srgb, var(--brass) 10%, transparent); }
    .all:focus-visible { outline: 2px solid var(--brass); outline-offset: 1px; }
    .all:disabled { color: var(--mut); opacity: .6; cursor: default; }
    .list { max-block-size: min(60vh, 460px); overflow-y: auto; overflow-x: hidden; }
    .ni { block-size: auto; min-block-size: 0; padding: .8rem 1rem; align-items: flex-start; border-block-end: 1px solid var(--line); }
    .ni:last-child { border-block-end: 0; }
    .ni ::ng-deep .mat-mdc-menu-item-text { display: flex; gap: .75rem; align-items: flex-start; white-space: normal; inline-size: 100%; }
    .ni.unread { background: color-mix(in srgb, var(--brass) 7%, transparent); }
    .sev { flex: none; display: grid; place-items: center; inline-size: 34px; block-size: 34px; border-radius: 10px; }
    .sev mat-icon { inline-size: 18px; block-size: 18px; font-size: 18px; margin: 0; }
    .sev.info { color: var(--info); background: color-mix(in srgb, var(--info) 12%, transparent); }
    .sev.warn { color: var(--warn); background: color-mix(in srgb, var(--warn) 14%, transparent); }
    .sev.bad { color: var(--bad); background: color-mix(in srgb, var(--bad) 12%, transparent); }
    .nt { display: grid; gap: .2rem; min-inline-size: 0; flex: 1; text-align: start; }
    .nt b { font-weight: 700; font-size: .88rem; line-height: 1.4; }
    .nt small { color: var(--mut); font-size: .8rem; line-height: 1.5; }
    .nt time { color: var(--mut); font-size: .72rem; opacity: .85; }
    .dot { flex: none; inline-size: 8px; block-size: 8px; border-radius: 50%; background: var(--brass); margin-block-start: 7px; }
    .none { display: grid; justify-items: center; gap: .5rem; padding: 2rem 1rem; margin: 0; color: var(--mut); font-size: .85rem; }
    .none mat-icon { inline-size: 28px; block-size: 28px; font-size: 28px; opacity: .5; }
  `,
  template: `
    @if (facade.enabled) {
      <button matIconButton type="button" class="bell" [matMenuTriggerFor]="menu" (menuOpened)="facade.loadList()" [attr.aria-label]="'notif.title' | t">
        <mat-icon svgIcon="bell" />
        @if (facade.badge(); as b) { <span class="badge" aria-hidden="true">{{ b }}</span> }
        @if (facade.count() > 0) { <span class="sr-only">{{ 'notif.unread' | t: { n: facade.count() } }}</span> }
      </button>
      <mat-menu #menu="matMenu" xPosition="before" class="rq-notif">
        <div class="wrap">
          <div class="nh" (click)="$event.stopPropagation()" (keydown)="$event.stopPropagation()" tabindex="-1">
            <b>{{ 'notif.title' | t }}</b>
            @if (facade.count() > 0) { <span class="ncount" [attr.aria-label]="'notif.unread' | t: { n: facade.count() }">{{ facade.badge() }}</span> }
            <span class="grow"></span>
            <button type="button" class="all" [disabled]="!facade.count()" (click)="facade.markAllRead()">{{ 'notif.markAll' | t }}</button>
          </div>
          <div class="list">
            @for (n of facade.items(); track n.id) {
              <button mat-menu-item type="button" class="ni" [class.unread]="!n.read" (click)="open(n)">
                <span [class]="'sev ' + n.severity"><mat-icon [svgIcon]="icon[n.severity]" [attr.aria-label]="'notif.sev.' + n.severity | t" /></span>
                <span class="nt">
                  <b>{{ i18n.pick(n.title.ar, n.title.en) }}</b>
                  @if (i18n.pick(n.body.ar, n.body.en); as body) { <small>{{ body }}</small> }
                  <time [attr.datetime]="n.createdAt">{{ when(n) }}</time>
                </span>
                @if (!n.read) { <span class="dot" aria-hidden="true"></span> }
              </button>
            } @empty {
              <p class="none" role="status">@if (!facade.loading()) { <mat-icon svgIcon="bell" aria-hidden="true" /> }{{ (facade.loading() ? 'notif.loading' : 'notif.empty') | t }}</p>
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
    else if (isSafeExternal(n.link)) window.open(n.link, '_blank', 'noopener');
  }
}
