import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { I18n } from '../../../core/i18n/i18n.service';
import { Theme } from '../../../core/theme/theme.service';
import { Icon } from '../../../shared/ui/icon';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { TechData } from '../data/tech-data';
import { QueueList } from '../parts/queue-list';
import { TECH_LOGIN_URL } from '../tech.guard';
import { TechDialog, TechToast } from '../ui/tech-ui';

/** "Profile" (spec 17 section 11): who is signed in and their teams, language and theme, the sync queue (retry / discard), sync now, sign out (the phone forgets this person's data). */
@Component({
  selector: 'app-tech-profile',
  imports: [Icon, TPipe, QueueList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ 'tech.profile.title' | t }}</h1>
    @if (data.me(); as me) {
      <section class="t-card me">
        <div class="name">{{ i18n.pick(me.name, me.nameEn ?? undefined) }}</div>
        <div class="t-muted" dir="ltr">{{ me.email }}</div>
        <div class="t-muted lbl">{{ 'tech.profile.teams' | t }}</div>
        @for (t of me.teams; track t.id) {
          <div class="t-row"><span class="t-pill">{{ 'tech.kind.' + t.kind | t }}</span><b>{{ i18n.pick(t.name, t.nameEn ?? undefined) }}</b></div>
        } @empty { <p class="t-note">{{ 'tech.notLinked' | t }}</p> }
      </section>
    }
    <div class="t-actions">
      <button type="button" class="t-btn" (click)="i18n.toggle()">{{ 'tech.profile.language' | t }}</button>
      <button type="button" class="t-btn" (click)="theme.toggle()"><app-icon [name]="theme.mode() === 'dark' ? 'sun' : 'moon'" [size]="18" />{{ (theme.mode() === 'dark' ? 'tech.profile.themeLight' : 'tech.profile.theme') | t }}</button>
    </div>

    <div class="t-sec">
      <h2>{{ 'tech.queue.title' | t }}</h2>
      <button type="button" class="t-btn small" [disabled]="!sync.online() || sync.syncing()" (click)="sync.run()"><app-icon name="refresh" [size]="16" />{{ 'tech.syncNow' | t }}</button>
    </div>
    <p class="t-muted">
      @if (sync.syncing()) { {{ 'tech.syncing' | t }} } @else if (!sync.entries().length) { {{ 'tech.synced' | t }} } @else { {{ 'tech.queue' | t: { n: sync.entries().length } }} }
      @if (sync.lastSync(); as at) { · {{ 'tech.lastUpdated' | t: { t: when(at) } }} }
    </p>
    <app-tech-queue />

    <button type="button" class="t-btn danger quiet block out" (click)="logout()"><app-icon name="logout" [size]="18" />{{ 'tech.profile.logout' | t }}</button>`,
  styles: `
    h1 { margin-bottom: 12px; }
    .name { font-weight: 700; font-size: 18px; }
    .lbl { margin-block: 10px 6px; }
    .me .t-row { margin-bottom: 6px; }
    .t-actions { margin-bottom: 8px; }
    .out { margin-top: 24px; }
  `,
})
export default class ProfilePage {
  protected readonly i18n = inject(I18n);
  protected readonly theme = inject(Theme);
  protected readonly data = inject(TechData);
  protected readonly sync = this.data.sync;
  private readonly dialog = inject(TechDialog);
  private readonly toast = inject(TechToast);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  protected when(iso: string): string { return this.i18n.date(iso, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); }

  /** sign out here (not the admin one, which sends to the admin sign-in): the session ends on the server, and the phone forgets the cache and the queue */
  protected async logout(): Promise<void> {
    const n = this.sync.entries().length;
    if (n && !(await this.dialog.ask(this.i18n.t('tech.profile.logoutConfirm', { n }), { yes: this.i18n.t('tech.profile.logout'), no: this.i18n.t('tech.confirm.no'), danger: true }))) return;
    // no replay may write after the queue is cleared
    await this.sync.halt();
    // the server session must end (the refresh cookie would sign the next person in as this one); without network the phone stays signed in
    if (!(await this.auth.logout(TECH_LOGIN_URL))) {
      this.sync.resume();
      this.toast.show(this.i18n.t('tech.profile.logoutOffline'), 5000);
      return;
    }
    await this.data.forget();
    await this.router.navigateByUrl(TECH_LOGIN_URL);
  }
}
