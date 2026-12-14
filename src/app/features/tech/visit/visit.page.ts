import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { RESOLUTION_MAX, TechVisit, mapUrlOf, resolutionValid, statusTone, telUrl, visitTarget } from '../../../domain/tech/tech';
import { Icon } from '../../../shared/ui/icon';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { Loaded, TechData } from '../data/tech-data';
import { FieldNotes } from '../parts/field-notes';
import { QueueList } from '../parts/queue-list';
import { SignSheet, Signed } from '../parts/sign-sheet';
import { TechPhotos } from '../parts/tech-photos';
import { TechDialog, TechToast } from '../ui/tech-ui';

/**
 * A service visit (spec 17 R8, R9): the customer and the door with its warranty, the request, "mark done" with the resolution note (3..500) and an optional amount for a paid
 * visit, photos, the customer's signature and field notes. Writes are queued like the job's.
 */
@Component({
  selector: 'app-tech-visit',
  imports: [RouterLink, Icon, TPipe, FieldNotes, TechPhotos, SignSheet, QueueList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="t-top">
      <a class="t-back" routerLink="/tech" [attr.aria-label]="'tech.back' | t"><app-icon name="back" [size]="20" /></a>
      <h1>{{ 'tech.visit.title' | t }}</h1>
    </div>
    @if (state(); as s) {
      @if (visit(); as v) {
        @if (!s.fresh && s.at) { <p class="t-stamp"><app-icon name="cloud-off" [size]="14" />{{ 'tech.cached' | t }} · {{ 'tech.lastUpdated' | t: { t: when(s.at) } }}</p> }
        <section class="t-card">
          <div class="t-row between">
            <b class="mono">{{ v.no }}</b>
            <span [class]="'t-pill ' + tone(v.status)">{{ 'tech.status.' + v.status | t }}</span>
          </div>
          <div class="t-row t-muted gap">
            <span class="mono">{{ v.orderNo }}</span><span>{{ day(v.date) }}</span><span>{{ 'tech.window.' + v.window | t }}</span>
            <span [class]="'t-pill ' + (v.inWarranty ? 'ok' : 'warn')">{{ (v.inWarranty ? 'tech.visit.warranty' : 'tech.visit.noWarranty') | t }}</span>
          </div>
        </section>
        <section class="t-card">
          <div class="t-muted">{{ 'tech.job.customer' | t }}</div>
          <div class="name">{{ v.customer.name }}</div>
          @if (v.customer.phone) { <div class="mono t-muted">{{ v.customer.phone }}</div> }
          <div class="t-muted">{{ 'tech.job.address' | t }}</div>
          <div>{{ v.address }}</div>
          <div class="t-quick">
            <a class="t-btn" [attr.href]="tel()" [class.off]="!tel()"><app-icon name="phone" [size]="22" />{{ 'tech.job.call' | t }}</a>
            <a class="t-btn" [attr.href]="v.customer.whatsappUrl" [class.off]="!v.customer.whatsappUrl" target="_blank" rel="noopener"><app-icon name="message" [size]="22" />{{ 'tech.job.whatsapp' | t }}</a>
            <a class="t-btn" [attr.href]="map()" [class.off]="!map()" target="_blank" rel="noopener"><app-icon name="map-pin" [size]="22" />{{ 'tech.job.map' | t }}</a>
          </div>
        </section>
        <section class="t-card">
          <div class="t-muted">{{ 'tech.visit.description' | t }}</div>
          <p class="pre">{{ v.description }}</p>
          @if (v.door; as d) {
            <div class="t-muted">{{ 'tech.visit.door' | t }}</div>
            <div class="t-row between"><b>{{ i18n.pick(d.product, d.productEn ?? undefined) }}</b><span class="mono">{{ d.code }}</span></div>
            <div class="t-row t-muted gap">
              @if (d.color) { <span>{{ i18n.pick(d.color, d.colorEn ?? undefined) }}</span> }
              @if (d.size) { <span class="mono">{{ d.size }}</span> }
              @if (d.installedOn) { <span>{{ 'tech.visit.installedOn' | t: { d: day(d.installedOn) } }}</span> }
              @if (d.warrantyEndsOn) { <span>{{ 'tech.visit.warrantyEnds' | t: { d: day(d.warrantyEndsOn) } }}</span> }
            </div>
          }
        </section>

        <app-tech-queue [target]="target()" [onlyProblems]="true" />

        <div class="t-sec"><h2>{{ 'tech.job.status' | t }}</h2></div>
        @if (v.status === 'done') {
          <div class="t-card"><b>{{ 'tech.visit.done' | t }}</b>@if (v.resolutionNote) { <p class="pre">{{ v.resolutionNote }}</p> }</div>
        } @else if (v.canComplete && canEdit()) {
          <div class="t-card">
            <label class="t-field" [class.bad]="invalid()">{{ 'tech.visit.resolution' | t }}
              <textarea [attr.maxlength]="max" [value]="resolution()" (input)="resolution.set($any($event.target).value); invalid.set(false)"></textarea>
            </label>
            @if (!v.inWarranty) {
              <label class="t-field">{{ 'tech.visit.charge' | t }}
                <input type="number" inputmode="decimal" min="0" step="0.001" dir="ltr" [value]="charge()" (input)="charge.set($any($event.target).value)" />
              </label>
            }
            @if (invalid()) { <p class="t-error">{{ 'tech.visit.resolutionInvalid' | t }}</p> }
            <button type="button" class="t-btn ok block" (click)="complete(v)">{{ 'tech.visit.complete' | t }}</button>
          </div>
        }

        <div class="t-sec"><h2>{{ 'tech.sign.title' | t }}</h2></div>
        <div class="t-card">
          @if (v.signature) {
            <p class="ok-line"><app-icon name="check" [size]="18" />{{ 'tech.sign.done' | t: { name: v.signature.name, t: when(v.signature.signedAt) } }}</p>
          } @else if (canEdit()) {
            <button type="button" class="t-btn block" (click)="signing.set(true)"><app-icon name="pen" [size]="18" />{{ 'tech.sign.open' | t }}</button>
          }
        </div>

        <app-tech-photos ownerType="service-ticket" [ownerId]="v.id" [canAdd]="canEdit()" [count]="v.photos" [queued]="queuedPhotos()" />
        <app-tech-notes [notes]="v.fieldNotes" [canAdd]="canEdit()" [pendingIds]="pendingNoteIds()" (add)="note($event)" />
        @if (signing()) { <app-tech-sign [defaultName]="v.customer.name" (signed)="signed($event)" (cancel)="signing.set(false)" /> }
      } @else if (s.error) {
        <p class="t-error">{{ (s.error.status === 403 ? 'tech.visit.forbidden' : s.error.status === 404 ? 'tech.visit.notFound' : s.error.status === 0 ? 'tech.noCache' : 'tech.loadFailed') | t }}</p>
      }
    } @else {
      <p class="t-empty">{{ 'tech.loading' | t }}</p>
    }`,
  styles: `
    .mono { font-variant-numeric: tabular-nums; direction: ltr; unicode-bidi: isolate; }
    .gap { gap: 4px 12px; margin-top: 4px; }
    .name { font-weight: 700; font-size: 17px; }
    .pre { margin: 2px 0 8px; white-space: pre-wrap; }
    .t-btn.off { pointer-events: none; opacity: .4; }
    .ok-line { display: flex; gap: 6px; align-items: center; margin: 0; color: var(--ok); font-weight: 600; }
  `,
})
export default class VisitPage {
  readonly id = input.required<string>();
  protected readonly i18n = inject(I18n);
  private readonly data = inject(TechData);
  private readonly toast = inject(TechToast);
  private readonly dialog = inject(TechDialog);

  protected readonly state = signal<Loaded<TechVisit> | null>(null);
  protected readonly visit = computed(() => this.state()?.value ?? null);
  protected readonly resolution = signal('');
  protected readonly charge = signal('');
  protected readonly invalid = signal(false);
  protected readonly signing = signal(false);
  protected readonly max = RESOLUTION_MAX;
  protected readonly canEdit = computed(() => this.data.me()?.can.editVisits ?? true);
  protected readonly target = computed(() => visitTarget(this.id()));
  private readonly mine = computed(() => this.data.sync.entries().filter((e) => e.target === this.target()));
  protected readonly queuedPhotos = computed(() => this.mine().filter((e) => e.kind === 'photo').length);
  protected readonly pendingNoteIds = computed(() => this.mine().filter((e) => e.kind === 'visit-note').map((e) => e.id));
  protected readonly tel = computed(() => telUrl(this.visit()?.customer.phone));
  protected readonly map = computed(() => { const v = this.visit(); return v ? mapUrlOf(v.address, v.mapUrl) : null; });
  protected readonly tone = statusTone;

  constructor() {
    effect(() => {
      const id = this.id();
      this.data.sync.revision();
      untracked(() => void this.reload(id));
    });
  }

  protected async reload(id = this.id()): Promise<void> { this.state.set(await this.data.visit(id)); }

  protected async complete(v: TechVisit): Promise<void> {
    if (!resolutionValid(this.resolution())) { this.invalid.set(true); return; }
    const amount = this.charge().trim() ? Number(this.charge()) : null;
    const ok = await this.dialog.ask(this.i18n.t('tech.visit.confirm'), { yes: this.i18n.t('tech.confirm.yes'), no: this.i18n.t('tech.confirm.no') });
    if (!ok) return;
    await this.data.completeVisit(v, this.resolution(), amount != null && Number.isFinite(amount) && amount > 0 ? amount : null);
    this.toast.show(this.i18n.t('tech.toast.queued'));
    await this.reload();
  }

  protected async signed(s: Signed): Promise<void> {
    this.signing.set(false);
    await this.data.sign('service-ticket', this.id(), s.name, s.png);
    this.toast.show(this.i18n.t('tech.toast.queued'));
    await this.reload();
  }

  protected async note(text: string): Promise<void> {
    await this.data.addVisitNote(this.id(), text);
    await this.reload();
  }

  protected when(iso: string): string { return this.i18n.date(iso, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); }
  protected day(iso: string): string { return this.i18n.date(iso, { weekday: 'short', day: '2-digit', month: 'short' }); }
}
