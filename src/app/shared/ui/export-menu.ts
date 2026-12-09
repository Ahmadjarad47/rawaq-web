import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { TPipe } from '../pipes/t.pipe';

export type ExportFormat = 'xlsx' | 'csv';

/**
 * The export button every list shares (part 13): one compact "Export" menu with Excel (the first, default item) and CSV.
 * The page decides what each format does; `busy` shows the loading state while a file is being prepared.
 */
@Component({
  selector: 'app-export-menu',
  imports: [MatButtonModule, MatIconModule, MatMenuModule, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: inline-flex; }
    .caret { margin-inline: .15rem -.35rem; inline-size: 1.1rem; block-size: 1.1rem; font-size: 1.1rem; }
    .item { display: grid; line-height: 1.25; text-align: start; }
    .item b { font-weight: 600; }
    .item small { opacity: .7; }
    .spin { inline-size: 1rem; block-size: 1rem; border-radius: 50%; border: 2px solid currentColor; border-inline-end-color: transparent; animation: rq-spin .7s linear infinite; margin-inline-end: .5rem; flex: none; }
    @keyframes rq-spin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { .spin { animation-duration: 2s; } }
  `,
  template: `
    <button matButton="outlined" type="button" [matMenuTriggerFor]="menu" [disabled]="disabled() || busy()" [attr.aria-busy]="busy()" [attr.aria-label]="'common.export' | t">
      @if (busy()) { <span class="spin" aria-hidden="true"></span> } @else { <mat-icon svgIcon="download" /> }
      {{ 'common.export' | t }}
      <mat-icon class="caret" svgIcon="chevron-down" />
    </button>
    <mat-menu #menu="matMenu" xPosition="before">
      <button mat-menu-item type="button" (click)="picked.emit('xlsx')">
        <span class="item"><b>{{ 'common.excel' | t }}</b><small>{{ 'common.exportExcel' | t }}</small></span>
      </button>
      <button mat-menu-item type="button" (click)="picked.emit('csv')">
        <span class="item"><b>{{ 'common.csv' | t }}</b><small>{{ 'common.exportCsv' | t }}</small></span>
      </button>
    </mat-menu>`,
})
export class ExportMenu {
  readonly disabled = input(false);
  readonly busy = input(false);
  readonly picked = output<ExportFormat>();
}
