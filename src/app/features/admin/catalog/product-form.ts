import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { DOOR_COLORS, DOOR_FAMILIES, DoorColorId, DoorFamily, DoorType, Product } from '../../../domain/catalog/product';
import { newId } from '../../../domain/shared/dates';
import { Modal, TPipe } from '../../../shared/ui';
import { DoorViewer } from '../../../shared/three/door-viewer';
import { DOOR_LIMITS } from '../../../shared/three/door-spec';
import { draftClamped, draftSpec } from '../shared/door-3d.helpers';
import { registerDoor3dI18n } from '../shared/door-3d.i18n';

@Component({
  selector: 'app-product-form',
  imports: [Modal, TPipe, DoorViewer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .sw { display: flex; flex-wrap: wrap; gap: .5rem; }
    .sw button { display: inline-flex; align-items: center; gap: .45rem; border: 1px solid var(--line); background: var(--card); border-radius: 99px; padding: .3rem .8rem .3rem .5rem; font-size: .88rem; }
    .sw button[aria-pressed=true] { border-color: var(--brass); background: var(--brass-s); }
    .sw i { inline-size: 18px; block-size: 18px; border-radius: 50%; box-shadow: inset 0 0 0 1px color-mix(in srgb, black 25%, transparent); }
    .pf { display: grid; grid-template-columns: minmax(0, 1fr) minmax(280px, 380px); gap: 1.4rem; align-items: start; }
    .pf-prev { position: sticky; inset-block-start: 0; display: grid; gap: .6rem; }
    .pf-prev h3 { margin: 0; font-size: .95rem; }
    .pf-prev .hint { margin: 0; font-size: .8rem; color: var(--mut); }
    .pf-empty { display: grid; place-items: center; text-align: center; block-size: 380px; border: 1px dashed var(--line); border-radius: 12px; color: var(--mut); padding: 1rem; background: var(--bg); }
    .pf-sw { display: flex; flex-wrap: wrap; gap: .4rem; }
    .pf-sw button { inline-size: 30px; block-size: 30px; border-radius: 50%; border: 2px solid var(--line); padding: 0; cursor: pointer; box-shadow: inset 0 0 0 1px color-mix(in srgb, black 25%, transparent); }
    .pf-sw button[aria-checked=true] { border-color: var(--brass); outline: 2px solid var(--brass-s); }
    .pf-sw button:focus-visible { outline: 2px solid var(--brass); outline-offset: 2px; }
    @media (max-width: 900px) { .pf { grid-template-columns: 1fr; } .pf-prev { position: static; order: -1; } }
    .chk { display: flex; align-items: center; gap: .6rem; font-weight: 500; }`,
  template: `
    <app-modal size="xl" [heading]="(product() ? 'catalog.edit' : 'catalog.new') | t" (closed)="cancel.emit()">
      <div class="pf">
      <form class="grid2" id="product-form" (submit)="$event.preventDefault(); submit()">
        <label class="field">{{ 'common.type' | t }}
          <select [value]="type()" (change)="type.set($any($event.target).value)">
            <option value="PVC">{{ 'type.PVC' | t }}</option><option value="WPVC">{{ 'type.WPVC' | t }}</option>
          </select></label>
        <label class="field">{{ 'catalog.family' | t }}
          <select [value]="family()" (change)="family.set($any($event.target).value)">
            @for (f of families; track f) { <option [value]="f" [selected]="f === family()">{{ 'family.' + f | t }}</option> }
          </select></label>
        <label class="field">{{ 'catalog.nameAr' | t }}
          <input [value]="name()" (input)="name.set($any($event.target).value)" required /></label>
        <label class="field">{{ 'catalog.nameEn' | t }}
          <input dir="ltr" [value]="nameEn()" (input)="nameEn.set($any($event.target).value)" required /></label>
        <label class="field">{{ 'catalog.width' | t }}
          <input type="number" min="1" [value]="width()" (input)="width.set(+$any($event.target).value)" /></label>
        <label class="field">{{ 'catalog.height' | t }}
          <input type="number" min="1" [value]="height()" (input)="height.set(+$any($event.target).value)" /></label>
        <label class="field">{{ 'catalog.price' | t }}
          <input type="number" min="0" step="0.001" [value]="price()" (input)="price.set(+$any($event.target).value)" /></label>
        <div class="field"><span>{{ 'common.status' | t }}</span>
          <label class="chk"><input type="checkbox" [checked]="active()" (change)="active.set($any($event.target).checked)" /> {{ 'common.active' | t }}</label></div>
        <div class="field span2"><span>{{ 'catalog.colors' | t }}</span>
          <div class="sw">
            @for (c of colorOpts; track c.id) {
              <button type="button" [attr.aria-pressed]="colors().includes(c.id)" (click)="toggle(c.id)"><i [style.background]="c.hex"></i>{{ 'color.' + c.id | t }}</button>
            }
          </div></div>
        <label class="field span2">{{ 'catalog.desc' | t }}
          <textarea rows="2" [value]="description()" (input)="description.set($any($event.target).value)"></textarea></label>
        @if (error()) { <p class="alert bad span2" role="alert">{{ error() }}</p> }
      </form>
      <aside class="pf-prev" [attr.aria-label]="'door3d.live' | t">
        <h3>{{ 'door3d.live' | t }}</h3>
        @if (colors().length) {
          <app-door-viewer [spec]="preview()" height="380" [autoRotate]="true" [installButton]="false" [label]="'door3d.live' | t" />
          @if (colors().length > 1) {
            <div class="pf-sw" role="radiogroup" [attr.aria-label]="'door3d.colors' | t">
              @for (c of colors(); track c) {
                <button type="button" role="radio" [attr.aria-checked]="preview().colorId === c" [style.background]="hex(c)" [title]="'color.' + c | t" [attr.aria-label]="'color.' + c | t" (click)="previewColor.set(c)"></button>
              }
            </div>
          }
        } @else {
          <p class="pf-empty">{{ 'door3d.noColors' | t }}</p>
        }
        <p class="hint">{{ 'door3d.liveHint' | t: limits }}</p>
        @if (clamped()) { <p class="hint" role="status">{{ 'door3d.liveClamped' | t }}</p> }
      </aside>
      </div>
      <ng-container foot>
        <button class="btn ghost" type="button" (click)="cancel.emit()">{{ 'common.cancel' | t }}</button>
        <button class="btn primary" type="submit" form="product-form">{{ 'common.save' | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class ProductForm implements OnInit {
  private readonly i18n = inject(I18n);
  readonly product = input<Product | null>(null);
  readonly saved = output<Product>();
  readonly cancel = output<void>();
  protected readonly families = DOOR_FAMILIES;
  protected readonly colorOpts = DOOR_COLORS;

  protected readonly type = signal<DoorType>('PVC');
  protected readonly family = signal<DoorFamily>('plain');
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
