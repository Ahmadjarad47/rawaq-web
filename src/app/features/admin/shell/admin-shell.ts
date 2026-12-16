import { NotificationBell } from './notification-bell';
import { NotificationsFacade } from './notifications.facade';
import { MESSAGES as MESSAGING_MESSAGES } from '../messages/messages.i18n';
import { FOLLOWUP_MESSAGES } from '../quotes/quotes.followup.i18n';
import { Logo } from '../../../shared/ui/logo';
import { BreakpointObserver } from '@angular/cdk/layout';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatMenuModule } from '@angular/material/menu';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { filter, map } from 'rxjs';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { UsersStore, RolesStore } from '../../../core/auth/users.stores';
import { I18n } from '../../../core/i18n/i18n.service';
import { Seo } from '../../../core/seo/seo.service';
import { LiveEvents } from '../../../core/live-events.service';
import { Theme } from '../../../core/theme/theme.service';
import { DATA_MODE } from '../../../data/data.config';
import { resetMockData } from '../../../data/mock/local-repository';
import { initialsOf } from '../../../domain/users/user';
import { Confirm, TPipe } from '../../../shared/ui';
import { Toast } from '../../../core/toast.service';
import { SmoothScroll } from '../../../shared/motion';
import { NAV, NavGroup, permOf } from '../nav';

/** the ~20 setup screens and the site content fold into collapsible groups (the daily screens stay visible) */
const COLLAPSIBLE: ReadonlySet<NavGroup> = new Set<NavGroup>(['setup', 'site']);
import { MESSAGES as SETUP_MESSAGES } from '../setup/setup.i18n';
import { autoLabelTables } from '../../../shared/ui/table-labels';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { CommandPalette } from './command-palette';
import { SEARCH_MESSAGES } from './search.i18n';

@Component({
  selector: 'app-admin-shell',
  imports: [Logo, NotificationBell, RouterOutlet, RouterLink, RouterLinkActive, TPipe, SmoothScroll, MatSidenavModule, MatToolbarModule, MatListModule, MatIconModule, MatButtonModule, MatMenuModule, MatChipsModule, MatDividerModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-shell.html',
  styleUrl: './admin-shell.scss',
})
export class AdminShell {
  protected readonly i18n = inject(I18n);
  protected readonly theme = inject(Theme);
  protected readonly confirm = inject(Confirm);
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(Toast);
  private readonly usersStore = inject(UsersStore);
  private readonly rolesStore = inject(RolesStore);
  /** real-time updates: the service follows the session and opens/closes the SSE stream (http builds) */
  private readonly live = inject(LiveEvents);
  protected readonly open = signal(false);
  private readonly seoNoindex = inject(Seo).noindex();
  protected readonly mobile = toSignal(inject(BreakpointObserver).observe('(max-width: 900px)').pipe(map((r) => r.matches)), { initialValue: false });
  protected readonly initials = initialsOf;
  protected readonly groups = computed(() =>
    (['main', 'sales', 'factory', 'finance', 'setup', 'site', 'admin'] as const)
      .map((g) => ({ key: `nav.group.${g}`, collapsible: COLLAPSIBLE.has(g), items: NAV.filter((n) => n.group === g && (!n.httpOnly || DATA_MODE === 'http') && this.auth.can(`${permOf(n)}.view`)) }))
      .filter((g) => g.items.length));
  /** the current address (to open the collapsed group that holds the current page) */
  private readonly url = toSignal(this.router.events.pipe(filter((e) => e instanceof NavigationEnd), map(() => this.router.url)), { initialValue: this.router.url });
  /** groups the user opened or closed by hand (otherwise: open only around the current page) */
  private readonly groupToggled = signal<Record<string, boolean>>({});
  protected isGroupOpen(g: { key: string; items: { path: string }[] }): boolean {
    const t = this.groupToggled()[g.key];
    if (t !== undefined) return t;
    const u = this.url().split(/[?#]/)[0];
    return g.items.some((n) => u === '/admin/' + n.path || u.startsWith('/admin/' + n.path + '/'));
  }
  protected toggleGroup(g: { key: string; items: { path: string }[] }): void {
    const next = !this.isGroupOpen(g);
    this.groupToggled.update((m) => ({ ...m, [g.key]: next }));
  }
  protected readonly today = computed(() =>
    new Intl.DateTimeFormat(this.i18n.locale() + '-u-nu-latn', this.mobile()
      ? { weekday: 'short', day: 'numeric', month: 'short' } // phones: short enough to never be cut off
      : { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date()));
  protected readonly roleName = computed(() => { const r = this.auth.currentRole(); return r ? this.i18n.pick(r.name, r.nameEn) : ''; });
  /** the mock-data demo build only: the real API never shows the «نسخة تجريبية» chip nor the reset-data button */
  protected readonly demo = DATA_MODE !== 'http';
  /** other active users the demo can impersonate (never against the real API: no impersonation there) */
  protected readonly switchable = computed(() => DATA_MODE === 'http' ? [] : this.usersStore.items().filter((u) => u.status === 'active' && u.id !== this.auth.currentUser()?.id));
  /** part 14: the command palette (one at a time), opened by the top-bar button or Ctrl+K / ⌘K */
  private readonly dialog = inject(MatDialog);
  private palette: MatDialogRef<CommandPalette> | null = null;
  protected readonly isMac = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);
  protected openSearch(): void {
    if (this.palette) return;
    const phone = this.mobile();
    this.palette = this.dialog.open(CommandPalette, {
      panelClass: 'rq-palette', autoFocus: 'input.pal-input', restoreFocus: true, ariaLabel: this.i18n.t('search.title'),
      width: phone ? '100vw' : '680px', maxWidth: '100vw', height: phone ? '100dvh' : undefined, position: { top: phone ? '0' : '8vh' },
    });
    this.palette.afterClosed().subscribe(() => { this.palette = null; });
  }
  protected role(id: string): string { const r = this.rolesStore.byId(id); return r ? this.i18n.pick(r.name, r.nameEn) : ''; }

  constructor() {
    this.i18n.add(SETUP_MESSAGES);
    this.i18n.add(MESSAGING_MESSAGES);
    this.i18n.add(FOLLOWUP_MESSAGES);
    void inject(NotificationsFacade).init();
    // phones: label table cells from their headers so the stacked-card layout can show "column: value"
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => { const stop = autoLabelTables(host); destroyRef.onDestroy(stop); });
    // part 14: Ctrl+K / ⌘K anywhere in the admin opens the search (by the key position, so an Arabic keyboard layout works too)
    this.i18n.add(SEARCH_MESSAGES);
    afterNextRender(() => {
      const onKey = (e: KeyboardEvent): void => {
        if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.code === 'KeyK' || e.key.toLowerCase() === 'k')) { e.preventDefault(); this.openSearch(); }
      };
      host.ownerDocument.addEventListener('keydown', onKey);
      destroyRef.onDestroy(() => host.ownerDocument.removeEventListener('keydown', onKey));
    });
  }

  protected profile(): void {
    void this.router.navigate(['/admin/users'], { queryParams: { open: this.auth.currentUser()?.id } });
  }
  protected async switchTo(id: string): Promise<void> {
    await this.auth.switchUser(id);
    const first = NAV.find((n) => this.auth.can(`${permOf(n)}.view`));
    await this.router.navigateByUrl(first ? '/admin/' + first.path : '/admin/login');
  }
  protected async logout(): Promise<void> {
    if (!(await this.auth.logout())) { this.toast.show(this.i18n.t('auth.logoutFailed')); return; }
    await this.router.navigateByUrl('/admin/login');
  }
  protected async reset(): Promise<void> {
    if (await this.confirm.ask(this.i18n.t('common.reset') + '?')) { resetMockData(); location.reload(); }
  }
}
