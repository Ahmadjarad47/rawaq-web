import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { Alert, MATERIAL_UI, PageHead, TPipe } from '../../../shared/ui';
import { SizePreset } from '../../../domain/quotes/pricing';
import { SizeSettingsError, validateSizes } from '../../../domain/lookups/lookup';
import { SettingsFacade } from './setup.facade';
import { MESSAGES } from './setup.i18n';
import { failedRulesOf, setupErrorText } from './setup.errors';

@Component({
  selector: 'app-sizes-page',
  imports: [PageHead, TPipe, Alert, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './setup.scss',
  template: `
    <div class="stack">
      <app-page-head [title]="'setup.sizes.title' | t" [sub]="'setup.sub.sizes' | t" />
      <div class="page">
        <form class="stack" (submit)="$event.preventDefault(); save()">
          <div class="grid2">
            <mat-form-field><mat-label>{{ 'setup.sizes.minW' | t }}</mat-label><input matInput type="number" dir="ltr" [value]="minW()" (input)="minW.set(num($event))" /></mat-form-field>
            <mat-form-field><mat-label>{{ 'setup.sizes.maxW' | t }}</mat-label><input matInput type="number" dir="ltr" [value]="maxW()" (input)="maxW.set(num($event))" /></mat-form-field>
            <mat-form-field><mat-label>{{ 'setup.sizes.minH' | t }}</mat-label><input matInput type="number" dir="ltr" [value]="minH()" (input)="minH.set(num($event))" /></mat-form-field>
            <mat-form-field><mat-label>{{ 'setup.sizes.maxH' | t }}</mat-label><input matInput type="number" dir="ltr" [value]="maxH()" (input)="maxH.set(num($event))" /></mat-form-field>
          </div>
          <h3>{{ 'setup.sizes.presets' | t }}</h3>
          <div class="stack">
            @for (p of presets(); track $index; let i = $index) {
              <div class="row">
                <mat-form-field><mat-label>{{ 'setup.sizes.w' | t }}</mat-label><input matInput type="number" dir="ltr" [value]="p.w" (input)="setPreset(i, 'w', num($event))" /></mat-form-field>
                <mat-form-field><mat-label>{{ 'setup.sizes.h' | t }}</mat-label><input matInput type="number" dir="ltr" [value]="p.h" (input)="setPreset(i, 'h', num($event))" /></mat-form-field>
                <button matButton="outlined" class="danger" type="button" (click)="removePreset(i)">{{ 'common.delete' | t }}</button>
              </div>
            }
            <div><button matButton="outlined" type="button" (click)="addPreset()"><mat-icon svgIcon="plus" />{{ 'setup.sizes.addPreset' | t }}</button></div>
          </div>
          @if (errors().length) {
            <app-alert kind="bad">@for (e of errors(); track e) { <span style="display:block">{{ 'setup.sizes.err.' + e | t }}</span> }</app-alert>
          }
          <div><button matButton="filled" type="submit">{{ 'common.save' | t }}</button></div>
        </form>
      </div>
    </div>`,
})
export default class SizesPage {
  private readonly facade = inject(SettingsFacade);
  private readonly toast = inject(Toast);
  private readonly i18n = inject(I18n);
  protected readonly minW = signal(0); protected readonly maxW = signal(0);
  protected readonly minH = signal(0); protected readonly maxH = signal(0);
  protected readonly presets = signal<SizePreset[]>([]);
  protected readonly errors = signal<SizeSettingsError[]>([]);
  private filled = false;
  protected readonly s = computed(() => this.facade.byId('main'));

  constructor() {
    inject(I18n).add(MESSAGES);
    void this.facade.loadAdmin().catch((e) => this.toast.show(setupErrorText(e, this.i18n)));
    effect(() => {
      const s = this.s();
      if (!s || this.filled) return;
      this.filled = true;
      this.minW.set(s.sizes.minW); this.maxW.set(s.sizes.maxW); this.minH.set(s.sizes.minH); this.maxH.set(s.sizes.maxH);
      this.presets.set(s.presets.map((p) => ({ ...p })));
    });
  }
  protected num(e: Event): number { return Number((e.target as HTMLInputElement).value); }
  protected setPreset(i: number, k: 'w' | 'h', v: number): void { this.presets.update((l) => l.map((p, j) => (j === i ? { ...p, [k]: v } : p))); }
  protected addPreset(): void { this.presets.update((l) => [...l, { w: this.minW(), h: this.minH() }]); }
  protected removePreset(i: number): void { this.presets.update((l) => l.filter((_, j) => j !== i)); }

  protected async save(): Promise<void> {
    const sizes = { minW: this.minW(), maxW: this.maxW(), minH: this.minH(), maxH: this.maxH() };
    const err = validateSizes(sizes, this.presets());
    this.errors.set(err);
    const cur = this.s();
    if (err.length || !cur) return;
    try {
      await this.facade.saveSizes(sizes, this.presets());
    } catch (e) {
      const rules = failedRulesOf(e);
      if (rules.length) this.errors.set(rules as SizeSettingsError[]); else this.toast.show(setupErrorText(e, this.i18n), 5000);
      return;
    }
    this.toast.show(this.i18n.t('setup.updated'));
  }
}
