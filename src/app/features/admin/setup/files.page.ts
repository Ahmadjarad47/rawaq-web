import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { permChecker } from '../../../core/auth/can';
import { Toast } from '../../../core/toast.service';
import { filesErrorText } from '../../../data/http/files.errors';
import { DEFAULT_FILE_SETTINGS, PUBLIC_PHOTO_LIMIT_MAX, fileSettingsProblems } from '../../../domain/files/files';
import { Alert, MATERIAL_UI, PageHead, TPipe } from '../../../shared/ui';
import { FILES_MESSAGES } from '../shared/attachments/attachments.i18n';
import { SettingsFacade } from './setup.facade';
import { failedRulesOf } from './setup.errors';

const PAGE = {
  ar: {
    'fileset.title': 'المرفقات والتوقيعات', 'fileset.sub': 'توقيع العميل على إنجاز المهام، وعدد الصور التي يرفقها العميل من الصفحات العامة.',
    'fileset.readonly': 'تعديل هذه الإعدادات يحتاج صلاحية تعديل الإعدادات.', 'fileset.signatures': 'توقيع العميل',
    'fileset.delivery': 'مهمة التوصيل لا تُنجز إلا بعد توقيع العميل على الاستلام', 'fileset.installation': 'مهمة التركيب لا تُنجز إلا بعد توقيع العميل',
    'fileset.signHint': 'يوقّع العميل من نافذة المهمة (أو من تطبيق الفني) على شاشة اللمس، ويُحفظ التوقيع مع اسمه ووقته.',
    'fileset.public': 'صور العميل', 'fileset.limit': 'عدد الصور من الصفحة العامة', 'fileset.limitHint': 'مع طلب الصيانة (صفحة الباب) ومع التقييم. 0 يوقف الإرفاق. الحد الأقصى 10، وحجم الصورة حتى 10 ميغابايت.',
    'fileset.err.publicPhotoLimit': 'عدد الصور من 0 إلى 10.',
  },
  en: {
    'fileset.title': 'Attachments & signatures', 'fileset.sub': 'The customer signature on done jobs, and how many photos a customer may add from the public pages.',
    'fileset.readonly': 'Changing these settings needs the setup edit permission.', 'fileset.signatures': 'Customer signature',
    'fileset.delivery': 'A delivery job is done only after the customer signs for it', 'fileset.installation': 'An installation job is done only after the customer signs',
    'fileset.signHint': 'The customer signs on the touch screen from the job dialog (or the technician app); the signature is kept with the name and the time.',
    'fileset.public': 'Customer photos', 'fileset.limit': 'Photos from a public page', 'fileset.limitHint': 'With a service request (door page) and with a review. 0 switches it off. At most 10, each up to 10 MB.',
    'fileset.err.publicPhotoLimit': 'Photos: 0 to 10.',
  },
};

/** `setup/files` (part 15): the two signature switches and the public photo limit. */
@Component({
  selector: 'app-files-setup-page',
  imports: [PageHead, TPipe, Alert, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .help { margin: 0; font-size: .85rem; opacity: .75; }
    mat-form-field { inline-size: 100%; }
    .toggles { display: grid; gap: 10px; }
  `,
  template: `
    <div class="stack">
      <app-page-head [title]="'fileset.title' | t" [sub]="'fileset.sub' | t" />
      <div class="page">
        <form class="stack" (submit)="$event.preventDefault(); save()">
          @if (!canEdit()) { <app-alert kind="info">{{ 'fileset.readonly' | t }}</app-alert> }
          <h3 class="sec">{{ 'fileset.signatures' | t }}</h3>
          <div class="toggles">
            <mat-slide-toggle [checked]="delivery()" (change)="delivery.set($event.checked)" [disabled]="!canEdit()">{{ 'fileset.delivery' | t }}</mat-slide-toggle>
            <mat-slide-toggle [checked]="installation()" (change)="installation.set($event.checked)" [disabled]="!canEdit()">{{ 'fileset.installation' | t }}</mat-slide-toggle>
          </div>
          <p class="help">{{ 'fileset.signHint' | t }}</p>
          <h3 class="sec">{{ 'fileset.public' | t }}</h3>
          <div class="grid2">
            <div>
              <mat-form-field>
                <mat-label>{{ 'fileset.limit' | t }}</mat-label>
                <input matInput type="number" min="0" [max]="maxLimit" step="1" dir="ltr" [value]="limit()" (input)="limit.set(+val($event))" [disabled]="!canEdit()" />
              </mat-form-field>
              <p class="help">{{ 'fileset.limitHint' | t }}</p>
            </div>
          </div>
          @if (errors().length) { <app-alert kind="bad">@for (e of errors(); track e) { <span style="display:block">{{ 'fileset.err.' + e | t }}</span> }</app-alert> }
          @if (canEdit()) { <div><button matButton="filled" type="submit" [disabled]="saving()">{{ 'common.save' | t }}</button></div> }
        </form>
      </div>
    </div>`,
})
export default class FilesSetupPage {
  private readonly facade = inject(SettingsFacade);
  private readonly toast = inject(Toast);
  protected readonly i18n = inject(I18n);
  protected readonly can = permChecker();
  protected readonly canEdit = computed(() => this.can('setup.edit'));
  protected readonly maxLimit = PUBLIC_PHOTO_LIMIT_MAX;
  protected readonly delivery = signal(DEFAULT_FILE_SETTINGS.requireDeliverySignature);
  protected readonly installation = signal(DEFAULT_FILE_SETTINGS.requireInstallationSignature);
  protected readonly limit = signal(DEFAULT_FILE_SETTINGS.publicPhotoLimit);
  protected readonly errors = signal<string[]>([]);
  protected readonly saving = signal(false);
  private filled = false;

  constructor() {
    this.i18n.add(PAGE);
    this.i18n.add(FILES_MESSAGES);
    void this.facade.loadAdmin().catch((e) => this.toast.show(filesErrorText(e, this.i18n)));
    effect(() => {
      const s = this.facade.byId('main');
      if (!s || this.filled) return;
      this.filled = true;
      const f = { ...DEFAULT_FILE_SETTINGS, ...(s.files ?? {}) };
      this.delivery.set(f.requireDeliverySignature); this.installation.set(f.requireInstallationSignature); this.limit.set(f.publicPhotoLimit);
    });
  }
  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }

  protected async save(): Promise<void> {
    const files = { requireDeliverySignature: this.delivery(), requireInstallationSignature: this.installation(), publicPhotoLimit: this.limit() };
    const bad = fileSettingsProblems(files);
    this.errors.set(bad);
    if (bad.length || !this.facade.byId('main') || this.saving()) return;
    this.saving.set(true);
    try {
      await this.facade.saveFiles(files);
      this.toast.show(this.i18n.t('setup.updated'));
    } catch (e) {
      const rules = failedRulesOf(e);
      if (rules.length) this.errors.set(rules); else this.toast.show(filesErrorText(e, this.i18n), 5000);
    } finally { this.saving.set(false); }
  }
}
