import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { TextFieldModule } from '@angular/cdk/text-field';
import { permChecker } from '../../../core/auth/can';
import { I18n } from '../../../core/i18n/i18n.service';
import { COLOR_IDS, DOOR_COLORS, DOOR_TYPES, DoorColorId, DoorType, FAMILY_IDS, FamilyId, Product } from '../../../domain/catalog/product';
import { newId } from '../../../domain/shared/dates';
import { Alert, MATERIAL_UI, Modal, TPipe } from '../../../shared/ui';
import { DoorViewer } from '../../../shared/three/door-viewer';
import { DOOR_LIMITS } from '../../../shared/three/door-spec';
import { draftClamped, draftSpec } from '../shared/door-3d.helpers';
import { registerDoor3dI18n } from '../shared/door-3d.i18n';
import { ProductMediaEditor } from './product-media-editor';

@Component({
  selector: 'app-product-form',
  imports: [...MATERIAL_UI, TextFieldModule, Alert, Modal, TPipe, DoorViewer, ProductMediaEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .sw { display: block; }
    .sw i { inline-size: 18px; block-size: 18px; border-radius: 50%; box-shadow: inset 0 0 0 1px color-mix(in srgb, black 25%, transparent); }
    .pf { display: grid; grid-template-columns: minmax(0, 1fr) minmax(280px, 380px); gap: 1.4rem; align-items: start; }
    .pf-main { display: grid; gap: 1rem; min-inline-size: 0; }
    .pf-prev { position: sticky; inset-block-start: 0; display: grid; gap: .6rem; }
    .pf-prev h3 { margin: 0; font-size: .95rem; }
    .pf-prev .hint { margin: 0; font-size: .8rem; color: var(--mut); }
    .pf-empty { display: grid; place-items: center; text-align: center; block-size: 380px; border: 1px dashed var(--line); border-radius: 12px; color: var(--mut); padding: 1rem; background: var(--bg); }
    .pf-sw { display: flex; flex-wrap: wrap; gap: .4rem; }
    .pf-sw i { display: block; inline-size: 20px; block-size: 20px; border-radius: 50%; box-shadow: inset 0 0 0 1px color-mix(in srgb, black 25%, transparent); }
    .pf-sw { flex-wrap: wrap; }
    mat-form-field { inline-size: 100%; }
    .grid2 { align-items: start; }
    @media (max-width: 900px) { .pf { grid-template-columns: 1fr; } .pf-prev { position: static; order: -1; } }
    .chk { display: flex; align-items: center; }`,
  template: `
    <app-modal size="xl" [heading]="(product() ? 'catalog.edit' : 'catalog.new') | t" (closed)="cancel.emit()">
      <div class="pf">
      <div class="pf-main">
      <form class="grid2" id="product-form" (submit)="$event.preventDefault(); submit()">
        <mat-form-field>
          <mat-label>{{ 'common.type' | t }}</mat-label>
          <mat-select [value]="type()" (selectionChange)="type.set($event.value)">
            @for (ty of types(); track ty) { <mat-option [value]="ty">{{ 'type.' + ty | t }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>{{ 'catalog.family' | t }}</mat-label>
          <mat-select [value]="family()" (selectionChange)="family.set($event.value)">
            @for (f of families(); track f) { <mat-option [value]="f">{{ 'family.' + f | t }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>{{ 'catalog.nameAr' | t }}</mat-label>
          <input matInput [value]="name()" (input)="name.set($any($event.target).value)" required />
        </mat-form-field>
        <mat-form-field>
          <mat-label>{{ 'catalog.nameEn' | t }}</mat-label>
          <input matInput dir="ltr" [value]="nameEn()" (input)="nameEn.set($any($event.target).value)" required />
        </mat-form-field>
        <mat-form-field>
          <mat-label>{{ 'catalog.width' | t }}</mat-label>
          <input matInput type="number" min="1" [value]="width()" (input)="width.set(+$any($event.target).value)" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>{{ 'catalog.height' | t }}</mat-label>
          <input matInput type="number" min="1" [value]="height()" (input)="height.set(+$any($event.target).value)" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>{{ 'catalog.price' | t }}</mat-label>
          <input matInput type="number" min="0" step="0.001" [value]="price()" (input)="price.set(+$any($event.target).value)" />
        </mat-form-field>
        <div class="chk"><mat-checkbox [checked]="active()" (change)="active.set($event.checked)">{{ 'common.active' | t }}</mat-checkbox></div>
        <div class="field span2"><span>{{ 'catalog.colors' | t }}</span>
          <mat-chip-listbox multiple class="sw" [aria-label]="'catalog.colors' | t">
            @for (c of colorOpts(); track c.id) {
              <mat-chip-option [selected]="colors().includes(c.id)" (selectionChange)="$event.isUserInput && toggle(c.id)"><i [style.background]="c.hex"></i>{{ 'color.' + c.id | t }}</mat-chip-option>
            }
          </mat-chip-listbox></div>
        <mat-form-field class="span2">
          <mat-label>{{ 'catalog.desc' | t }}</mat-label>
          <textarea matInput cdkTextareaAutosize cdkAutosizeMinRows="2" [value]="description()" (input)="description.set($any($event.target).value)"></textarea>
        </mat-form-field>
        @if (error()) { <app-alert kind="bad" class="span2">{{ error() }}</app-alert> }
      </form>
      <!-- part 28: outside the form, so Enter in an alt text does not submit the product -->
      <app-product-media-editor [productId]="product()?.id ?? null" [savedColors]="product()?.colors ?? []" [colors]="colors()"
        [canEdit]="can('catalog.edit')" (queued)="queuedFiles.set($event)" />
      </div>
      <aside class="pf-prev" [attr.aria-label]="'door3d.live' | t">
        <h3>{{ 'door3d.live' | t }}</h3>
        @if (colors().length) {
          <app-door-viewer [spec]="preview()" height="380" [autoRotate]="true" [installButton]="false" [label]="'door3d.live' | t"
            [modelUrl]="modelPreview()?.url ?? null" [tintMaterial]="modelPreview()?.tint ?? null" />
          @if (colors().length > 1) {
            <mat-button-toggle-group class="pf-sw" hideSingleSelectionIndicator [value]="preview().colorId" (change)="previewColor.set($event.value)" [aria-label]="'door3d.colors' | t">
              @for (c of colors(); track c) {
                <mat-button-toggle [value]="c" [matTooltip]="'color.' + c | t" [aria-label]="'color.' + c | t"><i [style.background]="hex(c)"></i></mat-button-toggle>
              }
            </mat-button-toggle-group>
          }
        } @else {
          <p class="pf-empty">{{ 'door3d.noColors' | t }}</p>
        }
        <p class="hint">{{ 'door3d.liveHint' | t: limits }}</p>
        @if (clamped()) { <p class="hint" role="status">{{ 'door3d.liveClamped' | t }}</p> }
      </aside>
      </div>
      <ng-container foot>
        <button matButton="text" type="button" (click)="cancel.emit()">{{ 'common.cancel' | t }}</button>
        <button matButton="filled" type="submit" form="product-form" [disabled]="uploading()">{{ 'common.save' | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class ProductForm implements OnInit {
  private readonly i18n = inject(I18n);
  readonly product = input<Product | null>(null);
  readonly saved = output<Product>();
  readonly cancel = output<void>();
  /** active master-data values, plus whatever the edited product already uses (even if since deactivated) */
  protected readonly families = computed(() => [...new Set([...FAMILY_IDS, this.family()])]);
  protected readonly types = computed(() => [...new Set([...DOOR_TYPES, this.type()])]);
  protected readonly colorOpts = computed(() => DOOR_COLORS.filter((c) => COLOR_IDS.includes(c.id) || this.colors().includes(c.id)));

  protected readonly type = signal<DoorType>('PVC');
  protected readonly family = signal<FamilyId>('plain');
  protected readonly name = signal('');
  protected readonly nameEn = signal('');
  protected readonly width = signal(90);
  protected readonly height = signal(210);
  protected readonly price = signal(0);
  protected readonly colors = signal<DoorColorId[]>(['white']);
  protected readonly description = signal('');
  protected readonly active = signal(true);
  private readonly submitted = signal(false);

  /** live 3D preview: size inputs are debounced so typing does not rebuild the model on every key */
  protected readonly limits = { minW: DOOR_LIMITS.minW, maxW: DOOR_LIMITS.maxW, minH: DOOR_LIMITS.minH, maxH: DOOR_LIMITS.maxH };
  protected readonly previewColor = signal<string | undefined>(undefined);
  private readonly size = signal({ w: this.width(), h: this.height() });
  protected readonly preview = computed(() => draftSpec({
    type: this.type(), family: this.family(), width: this.size().w, height: this.size().h, colors: this.colors(), colorId: this.previewColor(),
  }));
  protected readonly clamped = computed(() => draftClamped({ width: this.size().w, height: this.size().h }));

  /** part 28: photos and the 3D model; the live view shows the product's GLB (picked or uploaded) instead of the generated door */
  protected readonly can = permChecker();
  private readonly media = viewChild(ProductMediaEditor);
  protected readonly modelPreview = computed(() => this.media()?.modelPreview() ?? null);
  /** the files picked while the product is new: they go up once it is saved (`uploadQueued`) */
  protected readonly queuedFiles = signal<File[]>([]);
  protected readonly uploading = signal(false);

  protected readonly error = computed(() => {
    if (!this.submitted()) return '';
    if (!this.name().trim() || !this.nameEn().trim()) return this.i18n.t('common.required') + ': ' + this.i18n.t('common.name');
    if (!(this.width() > 0 && this.height() > 0 && this.price() > 0)) return this.i18n.t('catalog.err.size');
    if (!this.colors().length) return this.i18n.t('catalog.err.colors');
    return '';
  });

  constructor() {
    registerDoor3dI18n();
    effect((onCleanup) => {
      const w = this.width(), h = this.height();
      const id = setTimeout(() => this.size.set({ w, h }), 250);
      onCleanup(() => clearTimeout(id));
    });
  }
  protected hex(id: string): string { return DOOR_COLORS.find((c) => c.id === id)?.hex ?? ''; }

  ngOnInit(): void {
    const p = this.product();
    if (!p) return;
    this.type.set(p.type); this.family.set(p.family); this.name.set(p.name); this.nameEn.set(p.nameEn);
    this.width.set(p.width); this.height.set(p.height); this.size.set({ w: p.width, h: p.height }); this.price.set(p.price); this.colors.set([...p.colors]);
    this.description.set(p.description ?? ''); this.active.set(p.active);
  }
  protected toggle(id: DoorColorId): void {
    this.colors.update((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  }
  /**
   * Called by the page once a NEW product is saved: the queued photos and model go up one by one with their progress (spec 28 section 11).
   * Resolves true when nothing is left to send (the dialog may close); false keeps it open with the failed files and «إعادة المحاولة».
   */
  async uploadQueued(productId: string): Promise<boolean> {
    const editor = this.media();
    if (!editor || !this.queuedFiles().length) return true;
    this.uploading.set(true);
    try { return await editor.flush(productId); } finally { this.uploading.set(false); }
  }
  protected submit(): void {
    this.submitted.set(true);
    if (this.error()) return;
    this.saved.emit({
      id: this.product()?.id ?? newId('p'), type: this.type(), family: this.family(), name: this.name().trim(), nameEn: this.nameEn().trim(),
      width: this.width(), height: this.height(), price: this.price(), colors: this.colors(), active: this.active(),
      description: this.description().trim() || undefined,
    });
  }
}
