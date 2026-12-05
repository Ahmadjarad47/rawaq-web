import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { DoorSpec } from '../../../shared/three/door-spec';
import { DoorViewer } from '../../../shared/three/door-viewer';
import type { ViewerMode } from '../../../shared/three/door-engine';
import { MATERIAL_UI, Modal, TPipe } from '../../../shared/ui';
import { colorChoices } from './door-3d.helpers';
import { DOOR3D_MESSAGES } from './door-3d.i18n';

/**
 * Large 3D view of one door (orbit + installation simulation) in a modal.
 * The viewer lives only while this component is mounted, so a screen may host at most one of these at a time
 * (one WebGL context). Parents guard `(closed)` while this modal is on top of another modal (Escape reaches both).
 */
@Component({
  selector: 'app-door-3d-modal',
  imports: [Modal, DoorViewer, TPipe, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './door-3d-modal.html',
  styleUrl: './door-3d-modal.scss',
})
export class Door3dModal {
  readonly spec = input.required<DoorSpec>();
  readonly heading = input.required<string>();
  readonly subtitle = input('');
  /** colour ids offered as swatches; null/empty = no swatch row */
  readonly colors = input<readonly string[] | null>(null);
  /** show the installation simulation toggle */
  readonly allowInstall = input(true);
  /** open directly in the installation simulation */
  readonly startInstall = input(false);
  readonly closed = output<void>();

  protected readonly i18n = inject(I18n);
  protected readonly color = linkedSignal(() => this.spec().colorId);
  protected readonly mode = linkedSignal<ViewerMode>(() => (this.startInstall() && this.allowInstall() ? 'install' : 'orbit'));
  protected readonly live = computed<DoorSpec>(() => ({ ...this.spec(), colorId: this.color() }));
  protected readonly swatches = computed(() => (this.colors() ? colorChoices(this.colors()!) : []));
  protected readonly installing = computed(() => this.mode() === 'install');
  protected readonly viewerLabel = computed(() => this.i18n.t('door3d.itemOf', { name: this.heading() }));

  constructor() { this.i18n.add(DOOR3D_MESSAGES); }

  protected toggleInstall(): void { this.mode.set(this.installing() ? 'orbit' : 'install'); }
  protected num(n: number): string { return this.i18n.number(n, Number.isInteger(n) ? 0 : 1); }
}
