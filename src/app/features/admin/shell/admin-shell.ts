import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener, afterNextRender, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { UsersStore, RolesStore } from '../../../core/auth/users.stores';
import { I18n } from '../../../core/i18n/i18n.service';
import { Theme } from '../../../core/theme/theme.service';
import { Toast } from '../../../core/toast.service';
import { resetMockData } from '../../../data/mock/local-repository';
import { PermModule, initialsOf } from '../../../domain/users/user';
import { Confirm, Icon, TPipe } from '../../../shared/ui';
import { SmoothScroll } from '../../../shared/motion';
import { NAV } from '../nav';
import { autoLabelTables } from '../../../shared/ui/table-labels';

@Component({
  selector: 'app-admin-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, TPipe, SmoothScroll],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-shell.html',
  styleUrl: './admin-shell.scss',
})
export class AdminShell {
  protected readonly i18n = inject(I18n);
  protected readonly theme = inject(Theme);
  protected readonly toast = inject(Toast);
  protected readonly confirm = inject(Confirm);
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly usersStore = inject(UsersStore);
  private readonly rolesStore = inject(RolesStore);
  protected readonly open = signal(false);
  protected readonly menuOpen = signal(false);
  protected readonly initials = initialsOf;
  protected readonly groups = computed(() =>
    (['main', 'sales', 'factory', 'finance', 'admin'] as const)
      .map((g) => ({ key: `nav.group.${g}`, items: NAV.filter((n) => n.group === g && this.auth.can(`${n.path as PermModule}.view`)) }))
      .filter((g) => g.items.length));
  protected readonly today = computed(() =>
    new Intl.DateTimeFormat(this.i18n.locale() + '-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date()));
  protected readonly roleName = computed(() => { const r = this.auth.currentRole(); return r ? this.i18n.pick(r.name, r.nameEn) : ''; });
  /** other active users the demo can impersonate */
  protected readonly switchable = computed(() => this.usersStore.items().filter((u) => u.status === 'active' && u.id !== this.auth.currentUser()?.id));
  protected role(id: string): string { const r = this.rolesStore.byId(id); return r ? this.i18n.pick(r.name, r.nameEn) : ''; }

  constructor() {
    // phones: label table cells from their headers so the stacked-card layout can show "column: value"
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => { const stop = autoLabelTables(host); destroyRef.onDestroy(stop); });
  }

  @HostListener('document:click', ['$event']) onDocClick(e: Event): void {
    if (this.menuOpen() && !(e.target as HTMLElement | null)?.closest?.('.umenu')) this.menuOpen.set(false);
  }
  @HostListener('document:keydown.escape') onEsc(): void { this.menuOpen.set(false); }

  protected profile(): void {
    this.menuOpen.set(false);
    void this.router.navigate(['/admin/users'], { queryParams: { open: this.auth.currentUser()?.id } });
  }
  protected async switchTo(id: string): Promise<void> {
    this.menuOpen.set(false);
    await this.auth.switchUser(id);
    const first = NAV.find((n) => this.auth.can(`${n.path as PermModule}.view`));
    await this.router.navigateByUrl(first ? '/admin/' + first.path : '/admin/login');
  }
  protected async logout(): Promise<void> {
    this.menuOpen.set(false);
    await this.auth.logout();
    await this.router.navigateByUrl('/admin/login');
  }
  protected async reset(): Promise<void> {
    if (await this.confirm.ask(this.i18n.t('common.reset') + '?')) { resetMockData(); location.reload(); }
  }
}
