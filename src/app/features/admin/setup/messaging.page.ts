import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { permChecker } from '../../../core/auth/can';
import { Toast } from '../../../core/toast.service';
import { MessagingApi } from '../../../data/http/messaging.api';
import { DEFAULT_MESSAGING, DailyRunStatus, DailyTask, DailyTasks, MessageLang } from '../../../domain/messaging/messaging';
import { Alert, Confirm, MATERIAL_UI, PageHead, Pill, PillKind, TPipe } from '../../../shared/ui';
import { dateTime } from '../messages/message-ui';
import { MESSAGES } from '../messages/messages.i18n';
import { messagingErrorText } from '../messages/messaging.errors';
import { SettingsFacade } from './setup.facade';
import { failedRulesOf, setupErrorText } from './setup.errors';

const RUN_KIND: Record<DailyRunStatus, PillKind> = { running: 'info', done: 'ok', failed: 'bad' };

/** `setup/messaging`: daily-tasks hour, morning digest, customer message language, channel status (read-only) and the daily tasks with "Run now". */
@Component({
  selector: 'app-messaging-setup-page',
  imports: [PageHead, TPipe, Alert, Pill, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .help { margin: 0; font-size: .85rem; opacity: .75; }
    mat-form-field { inline-size: 100%; }
    .chan { display: flex; flex-wrap: wrap; gap: .75rem 2rem; align-items: center; }
    .chan > span { display: inline-flex; gap: .5rem; align-items: center; }
    .runs { display: flex; flex-wrap: wrap; gap: .3rem; }
    .runs .none { color: var(--mut); }
  `,
  template: `
    <div class="stack">
      <app-page-head [title]="'msgset.title' | t" [sub]="'msgset.sub' | t" />

      <div class="page">
        <form class="stack" (submit)="$event.preventDefault(); save()">
          @if (!canEdit()) { <app-alert kind="info">{{ 'msgset.readonly' | t }}</app-alert> }
          <div class="grid2">
            <div>
              <mat-form-field>
                <mat-label>{{ 'msgset.hour' | t }}</mat-label>
                <input matInput type="number" min="0" max="23" step="1" dir="ltr" [value]="hour()" (input)="hour.set(+val($event))" [disabled]="!canEdit()" />
              </mat-form-field>
              <p class="help">{{ 'msgset.hourHint' | t }}</p>
            </div>
            <mat-form-field>
              <mat-label>{{ 'msgset.lang' | t }}</mat-label>
              <mat-select [value]="lang()" (selectionChange)="lang.set($event.value)" [disabled]="!canEdit()">
                <mat-option value="ar">{{ 'msg.lang.ar' | t }}</mat-option>
                <mat-option value="en">{{ 'msg.lang.en' | t }}</mat-option>
              </mat-select>
            </mat-form-field>
          </div>
          <div>
            <mat-slide-toggle [checked]="digest()" (change)="digest.set($event.checked)" [disabled]="!canEdit()">{{ 'msgset.digest' | t }}</mat-slide-toggle>
            <p class="help">{{ 'msgset.digestHint' | t }}</p>
          </div>
          <div>
            <mat-slide-toggle [checked]="digestEmail()" (change)="digestEmail.set($event.checked)" [disabled]="!canEdit() || !digest()">{{ 'msgset.digestEmail' | t }}</mat-slide-toggle>
          </div>
          @if (errors().length) {
            <app-alert kind="bad">@for (e of errors(); track e) { <span style="display:block">{{ ruleText(e) }}</span> }</app-alert>
          }
          @if (canEdit()) { <div><button matButton="filled" type="submit" [disabled]="saving()">{{ 'common.save' | t }}</button></div> }
        </form>
      </div>

      <div class="page">
        <h2>{{ 'msgset.channels' | t }}</h2>
        <div class="chan">
          <span>{{ 'msgset.wa' | t }}<app-pill [kind]="messaging().whatsappEnabled ? 'ok' : 'neutral'">{{ (messaging().whatsappEnabled ? 'msgset.enabled' : 'msgset.disabled') | t }}</app-pill></span>
          <span>{{ 'msgset.email' | t }}<app-pill [kind]="messaging().emailEnabled ? 'ok' : 'neutral'">{{ (messaging().emailEnabled ? 'msgset.enabled' : 'msgset.disabled') | t }}</app-pill></span>
        </div>
        <p class="help">{{ 'msgset.channelHint' | t }}</p>
      </div>

      <div class="page flush">
        <div class="stack" style="padding: 1rem 1rem 0">
          <h2>{{ 'msgset.tasks' | t }}</h2>
          @if (tasks()?.nextRunAt; as next) { <p class="help">{{ 'msgset.next' | t }}: {{ dt(next) }}</p> }
          @if (tasksError()) { <app-alert kind="bad">{{ tasksError() }}</app-alert> }
        </div>
        @if (tasks(); as ts) {
          <div class="tbl">
            <table mat-table [dataSource]="ts.tasks">
              <ng-container matColumnDef="task"><th mat-header-cell *matHeaderCellDef>{{ 'msgset.col.task' | t }}</th><td mat-cell *matCellDef="let t"><b>{{ i18n.pick(t.name.ar, t.name.en) }}</b><div class="mono muted">{{ t.code }}</div></td></ng-container>
              <ng-container matColumnDef="runs"><th mat-header-cell *matHeaderCellDef>{{ 'msgset.col.runs' | t }}</th>
                <td mat-cell *matCellDef="let t"><div class="runs">
                  @for (r of t.lastRuns; track r.day + r.attempt) {
                    <span [matTooltip]="runTip(r)"><app-pill [kind]="runKindOf(r)">{{ r.day.slice(5) }} · {{ 'msgset.run.' + r.status | t }}</app-pill></span>
                  } @empty { <span class="none">{{ 'msgset.noRuns' | t }}</span> }
                </div></td></ng-container>
              <ng-container matColumnDef="act"><th mat-header-cell *matHeaderCellDef><span class="sr-only">{{ 'common.actions' | t }}</span></th>
                <td mat-cell *matCellDef="let t">@if (canEdit()) { <button matButton="outlined" type="button" [disabled]="running() !== null" (click)="run(t)"><mat-icon svgIcon="play" />{{ 'msgset.run' | t }}</button> }</td></ng-container>
              <tr mat-header-row *matHeaderRowDef="cols"></tr>
              <tr mat-row *matRowDef="let t; columns: cols"></tr>
            </table>
          </div>
        } @else if (!tasksError()) {
          <p class="muted" style="padding: 0 1rem 1rem" role="status">{{ 'msgset.loading' | t }}</p>
        }
      </div>
    </div>`,
})
export default class MessagingSetupPage {
  private readonly facade = inject(SettingsFacade);
  private readonly api = inject(MessagingApi);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  protected readonly i18n = inject(I18n);
  protected readonly can = permChecker();
  protected readonly canEdit = computed(() => this.can('setup.edit'));
  protected readonly hour = signal(DEFAULT_MESSAGING.dailyTasksHour);
  protected readonly digest = signal(DEFAULT_MESSAGING.digestEnabled);
  protected readonly digestEmail = signal(DEFAULT_MESSAGING.digestEmail);
  protected readonly lang = signal<MessageLang>(DEFAULT_MESSAGING.customerMessageLang);
  protected readonly errors = signal<string[]>([]);
  protected readonly saving = signal(false);
  protected readonly messaging = computed(() => ({ ...DEFAULT_MESSAGING, ...(this.facade.byId('main')?.messaging ?? {}) }));
  protected readonly tasks = signal<DailyTasks | null>(null);
  protected readonly tasksError = signal('');
  protected readonly running = signal<string | null>(null);
  protected readonly cols = ['task', 'runs', 'act'];
  protected readonly runKind = RUN_KIND;
  private filled = false;

  constructor() {
    this.i18n.add(MESSAGES);
    void this.facade.loadAdmin().catch((e) => this.toast.show(setupErrorText(e, this.i18n)));
    effect(() => {
      const s = this.facade.byId('main');
      if (!s || this.filled) return;
      this.filled = true;
      const m = { ...DEFAULT_MESSAGING, ...(s.messaging ?? {}) };
      this.hour.set(m.dailyTasksHour); this.digest.set(m.digestEnabled); this.digestEmail.set(m.digestEmail); this.lang.set(m.customerMessageLang);
    });
    void this.loadTasks();
  }
  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected dt(iso: string | null): string { return dateTime(this.i18n, iso); }
  protected runKindOf(r: DailyTask['lastRuns'][number]): PillKind { return RUN_KIND[r.status]; }
  protected runTip(r: DailyTask['lastRuns'][number]): string { return [r.day, r.summary, r.error, this.i18n.t('msgset.attempt', { n: r.attempt })].filter(Boolean).join(' · '); }
  protected ruleText(rule: string): string { const k = 'msgset.err.' + rule; const t = this.i18n.t(k); return t === k ? rule : t; }

  private async loadTasks(): Promise<void> {
    this.tasksError.set('');
    try { this.tasks.set(await this.api.dailyTasks()); } catch (e) { this.tasksError.set(messagingErrorText(e, this.i18n)); }
  }

  protected async save(): Promise<void> {
    const h = this.hour();
    const bad: string[] = [];
    if (!Number.isInteger(h) || h < 0 || h > 23) bad.push('dailyTasksHour');
    this.errors.set(bad);
    if (bad.length || !this.facade.byId('main') || this.saving()) return;
    this.saving.set(true);
    try {
      await this.facade.saveMessaging({ dailyTasksHour: h, digestEnabled: this.digest(), digestEmail: this.digest() && this.digestEmail(), customerMessageLang: this.lang() });
      this.toast.show(this.i18n.t('setup.updated'));
      void this.loadTasks(); // the next run time follows the hour
    } catch (e) {
      const rules = failedRulesOf(e);
      if (rules.length) this.errors.set(rules); else this.toast.show(setupErrorText(e, this.i18n), 5000);
    } finally { this.saving.set(false); }
  }

  protected async run(t: DailyTask): Promise<void> {
    if (this.running() || !(await this.confirm.ask(this.i18n.t('msgset.runConfirm', { name: this.i18n.pick(t.name.ar, t.name.en) })))) return;
    this.running.set(t.code);
    try {
      const r = await this.api.runTask(t.code);
      this.toast.show(this.i18n.t('msgset.ran', { summary: r.summary ?? r.status }), 5000);
      await this.loadTasks();
    } catch (e) { this.toast.show(messagingErrorText(e, this.i18n), 5000); } finally { this.running.set(null); }
  }
}
