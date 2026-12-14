import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { OutboxEntry } from '../../../domain/tech/outbox';
import { JobStatusPayload } from '../../../domain/tech/tech';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { TechData } from '../data/tech-data';
import { TechDialog, TechToast } from '../ui/tech-ui';

/**
 * The sync queue (spec 17 section 6.3): what is waiting, and what came back as a conflict (412: "the office changed this record", refresh and retry with the new version, or discard)
 * or refused (the server's message, discard). `target` shows one record's entries only; `onlyProblems` hides the waiting ones.
 */
@Component({
  selector: 'app-tech-queue',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (e of list(); track e.id) {
      <div class="t-card q" [class.bad]="e.state !== 'pending'">
        <div class="t-row between">
          <b>{{ label(e) }}</b>
          <span [class]="'t-pill ' + (e.state === 'pending' ? 'warn' : 'bad')">{{ (e.state === 'pending' ? 'tech.pending' : e.state === 'conflict' ? 'tech.queue.conflict' : 'tech.queue.rejected') | t }}</span>
        </div>
        <div class="t-muted">{{ when(e.createdAt) }}</div>
        @if (e.state !== 'pending') {
          @if (e.error) { <p class="msg">{{ e.error }}</p> }
          <div class="t-actions">
            @if (e.state === 'conflict') { <button type="button" class="t-btn small primary" (click)="retry(e)">{{ 'tech.queue.retry' | t }}</button> }
            <button type="button" class="t-btn small" (click)="discard(e)">{{ 'tech.queue.discard' | t }}</button>
          </div>
        }
      </div>
    } @empty {
      @if (!onlyProblems()) { <p class="t-empty">{{ 'tech.queue.empty' | t }}</p> }
    }`,
  styles: `.q.bad { border-color: var(--bad); } .msg { margin: 6px 0 10px; font-size: 14px; }`,
})
export class QueueList {
  private readonly data = inject(TechData);
  private readonly i18n = inject(I18n);
  private readonly dialog = inject(TechDialog);
  private readonly toast = inject(TechToast);
  readonly target = input<string | null>(null);
  readonly onlyProblems = input(false);

  protected readonly list = computed(() => this.data.sync.entries()
    .filter((e) => !this.target() || e.target === this.target())
    .filter((e) => !this.onlyProblems() || e.state !== 'pending'));

  protected label(e: OutboxEntry): string {
    const s = e.kind === 'job-status' ? this.i18n.t('tech.status.' + (e.payload as JobStatusPayload).status) : '';
    return this.i18n.t('tech.op.' + e.kind, { s });
  }
  protected when(iso: string): string { return this.i18n.date(iso, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); }

  protected async retry(e: OutboxEntry): Promise<void> {
    await this.data.sync.retry(e);
    if (this.data.sync.problems().length) this.toast.show(this.i18n.t('tech.toast.conflict'));
  }
  protected async discard(e: OutboxEntry): Promise<void> {
    if (!(await this.dialog.ask(this.i18n.t('tech.queue.discardConfirm'), { yes: this.i18n.t('tech.queue.discard'), no: this.i18n.t('tech.confirm.no'), danger: true }))) return;
    await this.data.sync.discard(e);
  }
}
