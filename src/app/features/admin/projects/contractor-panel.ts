import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { permChecker } from '../../../core/auth/can';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { ProjectsApi } from '../../../data/http/projects.api';
import { ContractorPrice, ContractorTerms, priceDiffPercent } from '../../../domain/projects/project';
import { Alert, KwdPipe, MATERIAL_UI, TPipe } from '../../../shared/ui';
import { ProductsFacade } from '../catalog/products.facade';
import { ProjectsFacade } from './projects.facade';
import { MESSAGES } from './projects.i18n';

interface PriceRow { productId: string; unitPrice: number }

/** the contractor tab of a customer: the terms (discount, default retention, payment days) and the fixed price list, each saved with the terms' version (If-Match) */
@Component({
  selector: 'app-contractor-panel',
  imports: [TPipe, KwdPipe, Alert, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack">
      <h3>{{ 'contractor.terms' | t }}</h3>
      <div class="grid2">
        <mat-form-field><mat-label>{{ 'contractor.discount' | t }}</mat-label><input matInput type="number" min="0" max="50" step="0.5" [disabled]="!canEdit()" [value]="discount()" (input)="discount.set(val($event))" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'contractor.retention' | t }}</mat-label><input matInput type="number" min="0" max="20" step="0.5" [disabled]="!canEdit()" [value]="retention()" (input)="retention.set(val($event))" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'contractor.days' | t }}</mat-label><input matInput type="number" min="0" max="180" step="1" [disabled]="!canEdit()" [value]="days()" (input)="days.set(val($event))" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'contractor.notes' | t }}</mat-label><input matInput type="text" maxlength="300" [disabled]="!canEdit()" [value]="notes()" (input)="notes.set(val($event))" /></mat-form-field>
      </div>
      @if (termsError()) { <app-alert kind="bad">{{ 'contractor.termsInvalid' | t }}</app-alert> }
      @if (canEdit()) { <div class="row"><button matButton="filled" type="button" [disabled]="busy()" (click)="saveTerms()">{{ 'contractor.saveTerms' | t }}</button></div> }

      <h3>{{ 'contractor.prices' | t }}</h3>
      <p class="muted">{{ 'contractor.pricesHint' | t }}</p>
      @if (!terms()) { <app-alert kind="info">{{ 'contractor.firstTerms' | t }}</app-alert> }
      @else {
        @if (!rows().length) { <p class="muted">{{ 'contractor.noPrices' | t }}</p> }
        @else {
          <div class="tbl">
            <table mat-table [dataSource]="rows()">
              <ng-container matColumnDef="product"><th mat-header-cell *matHeaderCellDef>{{ 'contractor.col.product' | t }}</th><td mat-cell *matCellDef="let r">{{ name(r.productId) }}</td></ng-container>
              <ng-container matColumnDef="catalog"><th mat-header-cell *matHeaderCellDef class="num">{{ 'contractor.col.catalog' | t }}</th><td mat-cell *matCellDef="let r" class="num">{{ catalog(r.productId) | kwd }}</td></ng-container>
              <ng-container matColumnDef="price"><th mat-header-cell *matHeaderCellDef class="num">{{ 'contractor.col.price' | t }}</th>
                <td mat-cell *matCellDef="let r; let i = index" class="num price">
                  <mat-form-field subscriptSizing="dynamic"><input matInput type="number" min="0" step="0.001" [attr.aria-label]="'contractor.col.price' | t" [disabled]="!canEdit()" [value]="r.unitPrice" (input)="setPrice(i, +val($event))" /></mat-form-field>
                </td></ng-container>
              <ng-container matColumnDef="diff"><th mat-header-cell *matHeaderCellDef class="num">{{ 'contractor.col.diff' | t }}</th><td mat-cell *matCellDef="let r" class="num">{{ diff(r) }}%</td></ng-container>
              <ng-container matColumnDef="act"><th mat-header-cell *matHeaderCellDef><span class="sr-only">{{ 'common.actions' | t }}</span></th>
                <td mat-cell *matCellDef="let r; let i = index">@if (canEdit()) { <button matIconButton type="button" [attr.aria-label]="'contractor.remove' | t" (click)="remove(i)"><mat-icon svgIcon="close" /></button> }</td></ng-container>
              <tr mat-header-row *matHeaderRowDef="cols"></tr>
              <tr mat-row *matRowDef="let r; columns: cols"></tr>
            </table>
          </div>
        }
        @if (canEdit()) {
          <div class="row wrap">
            <mat-form-field subscriptSizing="dynamic">
              <mat-select [value]="''" (selectionChange)="add($event.value)" [aria-label]="'contractor.addProduct' | t">
                <mat-option value="">{{ 'contractor.pickProduct' | t }}</mat-option>
                @for (p of available(); track p.id) { <mat-option [value]="p.id">{{ p.name }}</mat-option> }
              </mat-select>
            </mat-form-field>
            <span class="grow"></span>
            <button matButton="filled" type="button" [disabled]="busy()" (click)="savePrices()">{{ 'contractor.savePrices' | t }}</button>
          </div>
        }
        @if (priceError()) { <app-alert kind="bad">{{ 'contractor.priceInvalid' | t }}</app-alert> }
      }
      @if (error(); as e) { <app-alert kind="bad">{{ e }}</app-alert> }
    </div>`,
  styles: `td.price { inline-size: 150px; }`,
})
export class ContractorPanel {
  readonly customerId = input.required<string>();
  protected readonly canEditPerm = permChecker();
  protected readonly canEdit = computed(() => this.canEditPerm('orders.edit'));
  private readonly api = inject(ProjectsApi);
  private readonly facade = inject(ProjectsFacade);
  private readonly products = inject(ProductsFacade);
  private readonly toast = inject(Toast);
  private readonly i18n = inject(I18n);

  protected readonly terms = signal<ContractorTerms | null>(null);
  protected readonly rows = signal<PriceRow[]>([]);
  protected readonly discount = signal('0');
  protected readonly retention = signal('0');
  protected readonly days = signal('0');
  protected readonly notes = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly termsError = signal(false);
  protected readonly priceError = signal(false);
  protected readonly cols = ['product', 'catalog', 'price', 'diff', 'act'];
  protected readonly available = computed(() => this.products.items().filter((p) => p.active && !this.rows().some((r) => r.productId === p.id)));

  constructor() {
    this.i18n.add(MESSAGES);
    this.products.load();
    effect(() => { const id = this.customerId(); untracked(() => { void this.load(id); }); });
  }

  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected name(id: string): string { const p = this.products.byId(id); return p ? this.i18n.pick(p.name, p.nameEn) : '—'; }
  protected catalog(id: string): number { return this.products.byId(id)?.price ?? 0; }
  protected diff(r: PriceRow): number { return priceDiffPercent(this.catalog(r.productId), r.unitPrice); }
  protected setPrice(i: number, v: number): void { this.rows.update((l) => l.map((r, k) => (k === i ? { ...r, unitPrice: v } : r))); }
  protected remove(i: number): void { this.rows.update((l) => l.filter((_, k) => k !== i)); }
  protected add(id: string): void { if (id) this.rows.update((l) => [...l, { productId: id, unitPrice: this.catalog(id) }]); }

  private apply(r: { terms: ContractorTerms | null; prices: ContractorPrice[] }): void {
    this.terms.set(r.terms);
    this.rows.set(r.prices.map((p) => ({ productId: p.productId, unitPrice: p.unitPrice })));
    if (r.terms) {
      this.discount.set(String(r.terms.discountPercent)); this.retention.set(String(r.terms.defaultRetentionPercent));
      this.days.set(String(r.terms.paymentTermsDays)); this.notes.set(r.terms.notes ?? '');
    }
  }
  private async load(id: string): Promise<void> {
    if (!this.facade.available) return;
    this.error.set(null);
    try { const r = await this.api.contractor(id); if (id === this.customerId()) this.apply(r); } catch (e) { this.error.set(this.facade.errorText(e)); }
  }

  protected async saveTerms(): Promise<void> {
    const d = +this.discount(), r = +this.retention(), n = +this.days();
    this.termsError.set(!(d >= 0 && d <= 50 && r >= 0 && r <= 20 && Number.isInteger(n) && n >= 0 && n <= 180));
    if (this.termsError() || this.busy()) return;
    this.busy.set(true); this.error.set(null);
    try {
      this.terms.set(await this.api.saveTerms(this.customerId(), { discountPercent: d, defaultRetentionPercent: r, paymentTermsDays: n, notes: this.notes() }, this.terms()?.version));
      this.toast.show(this.i18n.t('contractor.termsSaved'));
    } catch (e) { this.error.set(this.facade.errorText(e)); void this.load(this.customerId()); } finally { this.busy.set(false); }
  }
  protected async savePrices(): Promise<void> {
    const rows = this.rows();
    this.priceError.set(rows.some((r) => !(r.unitPrice > 0) || Math.round(r.unitPrice * 1000) / 1000 !== r.unitPrice) || new Set(rows.map((r) => r.productId)).size !== rows.length);
    if (this.priceError() || this.busy()) return;
    this.busy.set(true); this.error.set(null);
    try {
      this.apply(await this.api.savePrices(this.customerId(), rows, this.terms()?.version));
      this.toast.show(this.i18n.t('contractor.pricesSaved'));
    } catch (e) { this.error.set(this.facade.errorText(e)); void this.load(this.customerId()); } finally { this.busy.set(false); }
  }
}
