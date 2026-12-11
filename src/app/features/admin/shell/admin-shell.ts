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
import { map } from 'rxjs';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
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
import { SmoothScroll } from '../../../shared/motion';
import { NAV, permOf } from '../nav';
import { MESSAGES as SETUP_MESSAGES } from '../setup/setup.i18n';
import { autoLabelTables } from '../../../shared/ui/table-labels';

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
      .map((g) => ({ key: `nav.group.${g}`, items: NAV.filter((n) => n.group === g && (!n.httpOnly || DATA_MODE === 'http') && this.auth.can(`${permOf(n)}.view`)) }))
      .filter((g) => g.items.length));
  protected readonly today = computed(() =>
    new Intl.DateTimeFormat(this.i18n.locale() + '-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date()));
  protected readonly roleName = computed(() => { const r = this.auth.currentRole(); return r ? this.i18n.pick(r.name, r.nameEn) : ''; });
  /** other active users the demo can impersonate (never against the real API: no impersonation there) */
  protected readonly switchable = computed(() => DATA_MODE === 'http' ? [] : this.usersStore.items().filter((u) => u.status === 'active' && u.id !== this.auth.currentUser()?.id));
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
    await this.auth.logout();
    await this.router.navigateByUrl('/admin/login');
  }
  protected async reset(): Promise<void> {
    if (await this.confirm.ask(this.i18n.t('common.reset') + '?')) { resetMockData(); location.reload(); }
  }
}
