import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { TechJob, TechJobStatus, jobTarget, mapUrlOf, needsSignature, statusTone, telUrl } from '../../../domain/tech/tech';
import { Icon } from '../../../shared/ui/icon';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { Loaded, TechData } from '../data/tech-data';
import { FieldNotes } from '../parts/field-notes';
import { QueueList } from '../parts/queue-list';
import { SignSheet, Signed } from '../parts/sign-sheet';
import { TechPhotos } from '../parts/tech-photos';
import { TechDialog, TechToast } from '../ui/tech-ui';

/** the order the status buttons are offered in */
const ORDER: TechJobStatus[] = ['on-the-way', 'done', 'failed', 'planned'];

/**
 * A delivery or installation job (spec 17 R4, R5, section 11): call / WhatsApp / map, the doors, the notes, the status buttons the server allows (confirm before done and failed;
 * done needs the customer's signature first when the settings ask for it), photos, the customer's signature and field notes. Every write is queued and shown at once.
 */
@Component({
  selector: 'app-tech-job',
  imports: [RouterLink, Icon, TPipe, FieldNotes, TechPhotos, SignSheet, QueueList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './job.page.html',
  styleUrl: './job.page.scss',
})
export default class JobPage {
  readonly id = input.required<string>();
  protected readonly i18n = inject(I18n);
  private readonly data = inject(TechData);
  private readonly toast = inject(TechToast);
  private readonly dialog = inject(TechDialog);

  protected readonly state = signal<Loaded<TechJob> | null>(null);
  protected readonly job = computed(() => this.state()?.value ?? null);
  protected readonly signing = signal(false);
  protected readonly canEdit = computed(() => this.data.me()?.can.editJobs ?? true);
  protected readonly target = computed(() => jobTarget(this.id()));
  private readonly mine = computed(() => this.data.sync.entries().filter((e) => e.target === this.target()));
  protected readonly pendingSignature = computed(() => this.mine().some((e) => e.kind === 'signature'));
  protected readonly queuedPhotos = computed(() => this.mine().filter((e) => e.kind === 'photo').length);
  protected readonly pendingNoteIds = computed(() => this.mine().filter((e) => e.kind === 'job-note').map((e) => e.id));
  protected readonly statusPending = computed(() => this.mine().some((e) => e.kind === 'job-status' && e.state === 'pending'));
  protected readonly signatureRefused = computed(() => this.mine().some((e) => e.code === 'Job.SignatureRequired'));
  protected readonly buttons = computed(() => {
    const j = this.job();
    return j ? ORDER.filter((s) => j.allowedStatuses.includes(s)) : [];
  });
  protected readonly tone = statusTone;
  protected readonly tel = computed(() => telUrl(this.job()?.customer.phone));
  protected readonly map = computed(() => { const j = this.job(); return j ? mapUrlOf(j.address, j.mapUrl) : null; });

  constructor() {
    effect(() => {
      const id = this.id();
      this.data.sync.revision();
      untracked(() => void this.reload(id));
    });
  }

  protected async reload(id = this.id()): Promise<void> { this.state.set(await this.data.job(id)); }

  protected async move(status: TechJobStatus): Promise<void> {
    const j = this.job();
    if (!j) return;
    if (status === 'done' && needsSignature(j, this.pendingSignature())) {
      this.toast.show(this.i18n.t('tech.job.signatureFirst'));
      this.signing.set(true);
      return;
    }
    if (status === 'done' || status === 'failed') {
      const ok = await this.dialog.ask(this.i18n.t('tech.job.confirm.' + status), {
        yes: this.i18n.t('tech.confirm.yes'), no: this.i18n.t('tech.confirm.no'), danger: status === 'failed',
      });
      if (!ok) return;
    }
    await this.data.setJobStatus(j, status);
    this.toast.show(this.i18n.t('tech.toast.queued'));
    await this.reload();
  }

  protected async signed(s: Signed): Promise<void> {
    this.signing.set(false);
    await this.data.sign('job', this.id(), s.name, s.png);
    this.toast.show(this.i18n.t('tech.toast.queued'));
    await this.reload();
  }

  protected async note(text: string): Promise<void> {
    await this.data.addJobNote(this.id(), text);
    await this.reload();
  }

  protected when(iso: string): string { return this.i18n.date(iso, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); }
  protected day(iso: string): string { return this.i18n.date(iso, { weekday: 'long', day: '2-digit', month: 'short' }); }
}
