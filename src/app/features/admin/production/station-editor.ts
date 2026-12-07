import { ChangeDetectionStrategy, Component, OnInit, input, output, signal } from '@angular/core';
import { Alert, MATERIAL_UI, Modal, TPipe } from '../../../shared/ui';
import { STATION_KINDS, Station } from '../../../domain/production/production';
import { permChecker } from '../../../core/auth/can';

@Component({
  selector: 'app-station-editor',
  imports: [...MATERIAL_UI, Alert, Modal, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [heading]="(isNew() ? 'production.newStation' : 'production.editStation') | t" (closed)="closed.emit()">
      <form class="grid2" (submit)="$event.preventDefault(); submit()">
        <mat-form-field><mat-label>{{ 'production.stationName' | t }}</mat-label>
          <input matInput [value]="name()" (input)="name.set($any($event.target).value)" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'production.stationNameEn' | t }}</mat-label>
          <input matInput [value]="nameEn()" (input)="nameEn.set($any($event.target).value)" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'production.kind' | t }}</mat-label>
          <mat-select [value]="kind()" (selectionChange)="kind.set($event.value)">
            @for (k of kinds; track k) { <mat-option [value]="k">{{ 'production.kind.' + k | t }}</mat-option> }
          </mat-select></mat-form-field>
        <mat-form-field><mat-label>{{ 'production.capacity' | t }}</mat-label>
          <input matInput type="number" min="1" [value]="cap()" (input)="cap.set(+$any($event.target).value)" /></mat-form-field>
        <mat-slide-toggle class="span2" [checked]="active()" (change)="active.set($event.checked)">{{ 'production.stationActive' | t }}</mat-slide-toggle>
        @if (error()) { <app-alert kind="bad" class="span2">{{ error() | t }}</app-alert> }
      </form>
      <ng-container foot>
        @if (!isNew()) { @if (can('production.delete')) { <button matButton="outlined" class="danger" type="button" (click)="removed.emit()">{{ 'common.delete' | t }}</button> } }
        <span class="grow"></span>
        <button matButton="text" type="button" (click)="closed.emit()">{{ 'common.cancel' | t }}</button>
        <button matButton="filled" type="button" (click)="submit()">{{ 'common.save' | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class StationEditor implements OnInit {
  protected readonly can = permChecker();
  readonly station = input.required<Station>();
  readonly isNew = input(false);
  readonly removed = output<void>();
  readonly saved = output<Station>();
  readonly closed = output<void>();
  protected readonly kinds = STATION_KINDS;
  protected readonly name = signal('');
  protected readonly nameEn = signal('');
  protected readonly kind = signal<Station['kind']>('cutting');
  protected readonly cap = signal(1);
  protected readonly active = signal(true);
  protected readonly error = signal('');
  ngOnInit(): void { this.init(this.station()); }
  private init(s: Station): void {
    this.name.set(s.name); this.nameEn.set(s.nameEn ?? ''); this.kind.set(s.kind); this.cap.set(s.doorsPerDay); this.active.set(s.active);
  }
  protected submit(): void {
    if (!this.name().trim()) { this.error.set('common.required'); return; }
    if (!(this.cap() >= 1)) { this.error.set('production.capacityInvalid'); return; }
    this.saved.emit({ ...this.station(), name: this.name().trim(), nameEn: this.nameEn().trim() || undefined, kind: this.kind(), doorsPerDay: Math.floor(this.cap()), active: this.active() });
  }
}
