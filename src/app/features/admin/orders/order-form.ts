import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal, OnInit } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { ActivityFacade } from '../../../core/activity.facade';
import { Alert, KwdPipe, MATERIAL_UI, Modal, TPipe } from '../../../shared/ui';
import { Order, OrderItem, draftTotal, orderNo, validateDraft, DraftError } from '../../../domain/orders/order';
import { addDays, today } from '../../../domain/shared/dates';
import { CustomersFacade } from '../customers/customers.facade';
import { ProductsFacade } from '../catalog/products.facade';
import { OrdersFacade } from './orders.facade';
import { debounced } from '../../../data/server-pager';
import { DATA_MODE } from '../../../data/data.config';
import { OrderLookup, dateOf, isoOfDate, msg } from './order-ui';
import { Pill } from '../../../shared/ui';
import { ProjectsApi } from '../../../data/http/projects.api';
import { PriceHint, Project } from '../../../domain/projects/project';
import { MESSAGES as PROJECT_MESSAGES } from '../projects/projects.i18n';
import { ProjectsFacade } from '../projects/projects.facade';

const blank = (): OrderItem => ({ productId: '', qty: 1, unitPrice: 0 });

/** New / edit order modal. Pure rules live in domain/orders/order.ts. */
@Component({
  selector: 'app-order-form',
  imports: [Alert, Modal, TPipe, KwdPipe, Pill, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [heading]="(order() ? 'orders.form.editTitle' : 'orders.form.newTitle') | t" [wide]="true" (closed)="closed.emit()">
      <form class="stack" (submit)="$event.preventDefault(); submit()" id="order-form">
        <div class="grid2">
          <mat-form-field>
            <mat-label>{{ 'orders.form.customer' | t }}</mat-label>
            <input matInput type="text" autocomplete="off" [value]="custText()" (input)="onCustomerInput(val($event))" [matAutocomplete]="cust" [placeholder]="'orders.form.pickCustomer' | t" />
            <mat-autocomplete #cust="matAutocomplete" [displayWith]="customerLabel" (optionSelected)="pickCustomer($event.option.value)">
              @for (c of custOptions(); track c.id) { <mat-option [value]="c.id">{{ c.name }}</mat-option> }
            </mat-autocomplete>
          </mat-form-field>
          <mat-form-field>
            <mat-label>{{ 'orders.form.site' | t }}</mat-label>
            <input matInput type="text" [value]="site()" (input)="site.set(val($event))" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>{{ 'orders.form.due' | t }}</mat-label>
            <input matInput [matDatepicker]="dp" [value]="dueDateObj()" (dateChange)="dueDate.set(isoOf($event.value))" />
            <mat-datepicker-toggle matIconSuffix [for]="dp" />
            <mat-datepicker #dp />
          </mat-form-field>
          <mat-form-field>
            <mat-label>{{ 'orders.form.notes' | t }}</mat-label>
            <input matInput type="text" [value]="notes()" (input)="notes.set(val($event))" />
          </mat-form-field>
          @if (projects().length || projectId()) {
            <mat-form-field>
              <mat-label>{{ 'orders.form.project' | t }}</mat-label>
              <mat-select [value]="projectId()" (selectionChange)="onProject($event.value)">
                <mat-option value="">{{ 'orders.form.noProject' | t }}</mat-option>
                @for (p of projects(); track p.id) { <mat-option [value]="p.id">{{ p.no }} · {{ p.name }}</mat-option> }
              </mat-select>
            </mat-form-field>
          }
          @if (projectId()) {
            <mat-form-field>
              <mat-label>{{ 'orders.form.phase' | t }}</mat-label>
              <input matInput type="text" maxlength="60" [value]="phase()" (input)="phase.set(val($event))" />
            </mat-form-field>
          }
        </div>

        <div>
          <h3>{{ 'orders.form.items' | t }}</h3>
          <div class="tbl">
            <table mat-table [dataSource]="lines()" [trackBy]="byIndex">
              <ng-container matColumnDef="product">
                <th mat-header-cell *matHeaderCellDef>{{ 'orders.form.product' | t }}</th>
                <td mat-cell *matCellDef="let l; let i = index" class="wrap">
                  <mat-form-field subscriptSizing="dynamic">
                    <mat-select [aria-label]="'orders.form.product' | t" [value]="l.productId" (selectionChange)="pickProduct(i, $event.value)">
                      <mat-option value="">{{ 'orders.form.pickProduct' | t }}</mat-option>
                      @for (p of products.items(); track p.id) {
                        @if (p.active || p.id === l.productId) { <mat-option [value]="p.id">{{ lookup.productName(p.id) }} ({{ 'type.' + p.type | t }})</mat-option> }
                      }
                    </mat-select>
                  </mat-form-field>
                </td>
              </ng-container>
              <ng-container matColumnDef="color">
                <th mat-header-cell *matHeaderCellDef>{{ 'orders.form.color' | t }}</th>
                <td mat-cell *matCellDef="let l; let i = index">
                  <mat-form-field subscriptSizing="dynamic">
                    <mat-select [aria-label]="'orders.form.color' | t" [disabled]="!l.productId" [value]="l.color" (selectionChange)="patch(i, { color: $event.value })">
                      @for (c of colorsOf(l.productId); track c) { <mat-option [value]="c">{{ 'color.' + c | t }}</mat-option> }
                    </mat-select>
                  </mat-form-field>
                </td>
              </ng-container>
              <ng-container matColumnDef="qty">
                <th mat-header-cell *matHeaderCellDef>{{ 'common.qty' | t }}</th>
                <td mat-cell *matCellDef="let l; let i = index" class="qty">
                  <mat-form-field subscriptSizing="dynamic"><input matInput type="number" min="1" step="1" [value]="l.qty" [attr.aria-label]="'common.qty' | t" (input)="patch(i, { qty: +val($event) })" /></mat-form-field>
                </td>
              </ng-container>
              <ng-container matColumnDef="unit">
                <th mat-header-cell *matHeaderCellDef>{{ 'orders.form.unit' | t }}</th>
                <td mat-cell *matCellDef="let l; let i = index" class="price">
                  <mat-form-field subscriptSizing="dynamic"><input matInput type="number" min="0" step="0.001" [value]="l.unitPrice" [attr.aria-label]="'orders.form.unit' | t" (input)="editPrice(i, +val($event))" /></mat-form-field>
                  @if (hints()[i]; as h) {
                    <small class="hint">
                      <app-pill [kind]="h.source === 'catalog' ? 'neutral' : 'ok'">{{ hintLabel(h) }}</app-pill>
                      @if (h.unitPrice !== l.unitPrice) { <button type="button" class="link" (click)="useHint(i)">{{ 'orders.form.useSuggested' | t }} ({{ h.unitPrice | kwd }})</button> }
                    </small>
                  }
                </td>
              </ng-container>
              <ng-container matColumnDef="line">
                <th mat-header-cell *matHeaderCellDef class="num">{{ 'orders.form.line' | t }}</th>
                <td mat-cell *matCellDef="let l" class="num">{{ l.qty * l.unitPrice | kwd }}</td>
              </ng-container>
              <ng-container matColumnDef="act">
                <th mat-header-cell *matHeaderCellDef><span class="sr-only">{{ 'common.actions' | t }}</span></th>
                <td mat-cell *matCellDef="let l; let i = index"><button matIconButton type="button" [attr.aria-label]="'orders.form.removeLine' | t" [disabled]="lines().length < 2" (click)="removeLine(i)"><mat-icon svgIcon="close" /></button></td>
              </ng-container>
              <tr mat-header-row *matHeaderRowDef="cols"></tr>
              <tr mat-row *matRowDef="let l; columns: cols"></tr>
            </table>
          </div>
          <div class="row" style="justify-content: space-between; margin-block-start: .8rem">
            <button matButton="outlined" type="button" (click)="addLine()"><mat-icon svgIcon="plus" />{{ 'orders.form.addLine' | t }}</button>
            <b>{{ 'orders.form.total' | t }}: {{ total() | kwd }}</b>
          </div>
        </div>

        @if (serverError(); as e) { <app-alert kind="bad">{{ e }}</app-alert> }
        @if (errors().length && tried()) {
          <app-alert kind="bad">
            @for (e of errors(); track e) { <span class="blk">{{ 'orders.err.' + e | t }}</span> }
          </app-alert>
        }
      </form>
      <ng-container foot>
        <button matButton="outlined" type="button" (click)="closed.emit()">{{ 'common.cancel' | t }}</button>
        <button matButton="filled" type="submit" form="order-form" [disabled]="saving()">{{ 'common.save' | t }}</button>
      </ng-container>
    </app-modal>`,
  styles: `
    .blk { display: block; }
    td.qty { inline-size: 90px; } td.price { inline-size: 130px; }
    td mat-form-field { min-inline-size: 110px; }
    .hint { display: flex; gap: .4rem; align-items: center; flex-wrap: wrap; margin-block-start: .15rem; }
    .link { background: none; border: 0; padding: 0; color: var(--brass, inherit); cursor: pointer; font: inherit; text-decoration: underline; }
  `,
})
export class OrderForm implements OnInit {
  readonly order = input<Order>();
  /** a new phase order of a project (opened from the project page): the customer and the project are fixed in advance */
  readonly preset = input<{ customerId: string; customerName?: string; projectId: string; phase?: string }>();
  readonly closed = output<void>();
  readonly saved = output<string>();

  protected readonly customers = inject(CustomersFacade);
  protected readonly products = inject(ProductsFacade);
  protected readonly lookup = inject(OrderLookup);
  private readonly orders = inject(OrdersFacade);
  private readonly activity = inject(ActivityFacade);
  private readonly toast = inject(Toast);
  private readonly i18n = inject(I18n);

  protected readonly customerId = signal('');
  /** the customer picker searches the server (GET /customers/options?q=, debounced) instead of holding every customer */
  protected readonly custOptions = signal<{ id: string; name: string }[]>([]);
  protected readonly custText = signal('');
  private readonly custNames = new Map<string, string>();
  protected readonly customerLabel = (id: string): string => this.custNames.get(id) ?? this.customers.byId(id)?.name ?? '';
  private readonly searchCustomers = debounced((q: string) => { void this.loadCustomers(q); }, 300);
  private custSeq = 0;
  protected readonly site = signal('');
  protected readonly dueDate = signal(addDays(today(), 21));
  protected readonly notes = signal('');
  protected readonly lines = signal<OrderItem[]>([blank()]);
  protected readonly tried = signal(false);
  protected readonly saving = signal(false);
  /** http: the API's refusal (422 Order.* / 400 per field) in our words */
  protected readonly serverError = signal<string | null>(null);
  /** contract projects (docs/modules/20-projects.md): the customer's open projects, the chosen one and the phase of it */
  protected readonly projects = signal<Project[]>([]);
  protected readonly projectId = signal('');
  protected readonly phase = signal('');
  /** the server's suggested price per line index (a fixed price / the general discount / the catalogue price); a price the user typed is never overwritten */
  protected readonly hints = signal<Record<number, PriceHint>>({});
  private readonly touched = new Set<number>();
  private hintSeq = 0;
  private readonly projectsApi = inject(ProjectsApi);
  private readonly projectsFacade = inject(ProjectsFacade);

  protected readonly cols = ['product', 'color', 'qty', 'unit', 'line', 'act'];
  protected readonly dueDateObj = computed(() => dateOf(this.dueDate()));
  protected readonly isoOf = isoOfDate;
  protected readonly byIndex = (i: number): number => i;
  protected readonly total = computed(() => draftTotal(this.lines()));
  protected readonly errors = computed<DraftError[]>(() => validateDraft(this.draft()));

  constructor() {
    this.i18n.add(PROJECT_MESSAGES);
    inject(DestroyRef).onDestroy(() => this.searchCustomers.cancel());
    void this.loadCustomers('');
    this.products.load();
    if (DATA_MODE !== 'http') { this.customers.load(); this.orders.load(); }
  }

  ngOnInit(): void {
    const o = this.order();
    const preset = this.preset();
    if (!o && preset) {
      this.customerId.set(preset.customerId);
      this.custText.set(preset.customerName ?? '');
      if (preset.customerName) this.custNames.set(preset.customerId, preset.customerName);
      this.projectId.set(preset.projectId);
      this.phase.set(preset.phase ?? '');
      void this.loadProjects(preset.customerId);
      return;
    }
    if (!o) return;
    this.customerId.set(o.customerId);
    this.projectId.set(o.projectId ?? ''); this.phase.set(o.phase ?? '');
    void this.loadProjects(o.customerId);
    void this.refreshHints(false);
    this.custText.set(o.customerName ?? this.customers.byId(o.customerId)?.name ?? '');
    if (o.customerName) this.custNames.set(o.customerId, o.customerName);
    void this.loadCustomers('');
    this.site.set(o.site); this.dueDate.set(o.dueDate); this.notes.set(o.notes ?? '');
    this.lines.set(o.items.map((i) => ({ ...i })));
  }

  private async loadCustomers(q: string): Promise<void> {
    const n = ++this.custSeq;
    try {
      const r = await this.customers.options(q, this.customerId() || undefined);
      if (n !== this.custSeq) return;
      for (const c of r) this.custNames.set(c.id, c.name);
      this.custOptions.set(r);
    } catch { /* keep the options shown */ }
  }
  protected onCustomerInput(text: string): void {
    this.custText.set(text);
    if (!text.trim()) this.customerId.set(''); // cleared = no customer chosen
    this.searchCustomers(text);
  }
  protected pickCustomer(id: string): void {
    this.customerId.set(id);
    this.custText.set(this.customerLabel(id));
    this.projectId.set(''); this.phase.set('');
    void this.loadProjects(id);
    void this.refreshHints(!this.order());
  }

  /** the customer's open contract projects (an old order keeps its project even if it is closed now) */
  private async loadProjects(customerId: string): Promise<void> {
    try {
      const list = await this.projectsFacade.openFor(customerId);
      if (this.customerId() === customerId) this.projects.set(list);
    } catch { if (this.customerId() === customerId) this.projects.set([]); }
  }
  protected onProject(id: string): void { this.projectId.set(id); if (!id) this.phase.set(''); }

  /** the server's price for every line that has a product (http only); a new order takes it unless the user typed a price */
  private async refreshHints(autofill: boolean): Promise<void> {
    const customerId = this.customerId();
    if (DATA_MODE !== 'http' || !customerId) { this.hints.set({}); return; }
    const n = ++this.hintSeq;
    const idx: number[] = [];
    const lines = this.lines().flatMap((l, i) => {
      const p = this.products.byId(l.productId);
      if (!p) return [];
      idx.push(i);
      return [{ productId: l.productId, width: l.width ?? p.width, height: l.height ?? p.height, qty: Math.max(1, l.qty || 1) }];
    });
    if (!lines.length) { this.hints.set({}); return; }
    try {
      const r = await this.projectsApi.priceCheck(customerId, lines, (id) => this.products.byId(id)?.price ?? 0);
      if (n !== this.hintSeq || customerId !== this.customerId()) return;
      const map: Record<number, PriceHint> = {};
      r.forEach((h, k) => { map[idx[k]] = h; });
      this.hints.set(map);
      if (autofill) this.lines.update((ls) => ls.map((x, i) => (map[i] && !this.touched.has(i) ? { ...x, unitPrice: map[i].unitPrice } : x)));
    } catch { /* no hint: the catalogue price stays */ }
  }
  protected hintLabel(h: PriceHint): string {
    return h.source === 'fixed' ? this.i18n.t('orders.form.priceFixed')
      : h.source === 'discount' ? this.i18n.t('orders.form.priceDiscount', { n: h.discountPercent ?? 0 }) : this.i18n.t('orders.form.priceCatalog');
  }
  protected editPrice(i: number, price: number): void { this.touched.add(i); this.patch(i, { unitPrice: price }); }
  protected useHint(i: number): void { const h = this.hints()[i]; if (h) { this.touched.delete(i); this.patch(i, { unitPrice: h.unitPrice }); } }

  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected colorsOf(productId: string): string[] { return this.products.byId(productId)?.colors ?? []; }
  private draft() {
    return {
      customerId: this.customerId(), site: this.site(), dueDate: this.dueDate(), items: this.lines(), notes: this.notes(),
      projectId: this.projectId() || undefined, phase: this.projectId() ? this.phase() : undefined,
    };
  }
  protected patch(i: number, p: Partial<OrderItem>): void { this.lines.update((l) => l.map((x, k) => (k === i ? { ...x, ...p } : x))); }
  protected addLine(): void { this.lines.update((l) => [...l, blank()]); }
  protected removeLine(i: number): void {
    if (this.lines().length < 2) return;
    this.lines.update((l) => l.filter((_, k) => k !== i));
    const shifted = [...this.touched].filter((k) => k !== i).map((k) => (k > i ? k - 1 : k));
    this.touched.clear(); shifted.forEach((k) => this.touched.add(k));
    void this.refreshHints(false);
  }
  protected pickProduct(i: number, id: string): void {
    const p = this.products.byId(id);
    this.touched.delete(i);
    this.patch(i, p ? { productId: id, unitPrice: p.price, color: p.colors[0], width: p.width, height: p.height } : { productId: '', unitPrice: 0, color: undefined });
    void this.refreshHints(!this.order());
  }

  protected async submit(): Promise<void> {
    this.tried.set(true);
    if (this.errors().length || this.saving()) return;
    this.saving.set(true);
    this.serverError.set(null);
    const existing = this.order();
    let o: Order;
    // the store's copy carries the freshest version (a stale-write reload replaced it)
    try { o = existing ? await this.orders.update(this.orders.byId(existing.id) ?? existing, this.draft()) : await this.orders.create(this.draft()); } catch (e) {
      this.serverError.set(this.orders.errorText(e));
      this.saving.set(false);
      return;
    }
    const no = orderNo(o);
    if (!existing) await this.activity.log('order', msg('ar', 'orders.log.new', { id: no }), msg('en', 'orders.log.new', { id: no }));
    this.toast.show(this.i18n.t(existing ? 'orders.updated' : 'orders.created', { id: no }));
    this.saving.set(false);
    this.saved.emit(o.id);
  }
}
