import { ChangeDetectionStrategy, Component, OnInit, input, output, signal } from '@angular/core';
import { Modal, TPipe } from '../../../shared/ui';
import { STATION_KINDS, Station } from '../../../domain/production/production';

@Component({
  selector: 'app-station-editor',
  imports: [Modal, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [heading]="'production.editStation' | t" (closed)="closed.emit()">
      <form class="grid2" (submit)="$event.preventDefault(); submit()">
        <label class="field">{{ 'production.stationName' | t }}
          <input [value]="name()" (input)="name.set($any($event.target).value)" /></label>
        <label class="field">{{ 'production.stationNameEn' | t }}
          <input [value]="nameEn()" (input)="nameEn.set($any($event.target).value)" /></label>
        <label class="field">{{ 'production.kind' | t }}
          <select [value]="kind()" (change)="kind.set($any($event.target).value)">
            @for (k of kinds; track k) { <option [value]="k" [selected]="k === kind()">{{ 'production.kind.' + k | t }}</option> }
          </select></label>
        <label class="field">{{ 'production.capacity' | t }}
          <input type="number" min="1" [value]="cap()" (input)="cap.set(+$any($event.target).value)" /></label>
        <label class="row span2"><input type="checkbox" [checked]="active()" (change)="active.set($any($event.target).checked)" /> {{ 'production.stationActive' | t }}</label>
        @if (error()) { <p class="alert bad span2">{{ error() | t }}</p> }
      </form>
      <ng-container foot>
        <button class="btn ghost" type="button" (click)="closed.emit()">{{ 'common.cancel' | t }}</button>
        <button class="btn primary" type="button" (click)="submit()">{{ 'common.save' | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class StationEditor implements OnInit {
  readonly station = input.required<Station>();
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
