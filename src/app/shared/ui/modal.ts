import { ChangeDetectionStrategy, Component, DestroyRef, OnDestroy, TemplateRef, AfterViewInit, computed, inject, input, output, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { filter } from 'rxjs';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | 'full';

const WIDTH: Record<ModalSize, string> = { sm: '440px', md: '600px', lg: '820px', xl: '1100px', full: '98vw' };

/**
 * Shared dialog, now a thin wrapper over Angular Material's MatDialog. Callers keep the same API
 * (`<app-modal [heading] [size] (closed)>` with `[sub]`, `[head]`, `[foot]` slots, shown/hidden with `@if`):
 * the dialog opens when the component is created and closes when it is destroyed.
 * Phones: full-width bottom sheet (CSS in admin-material.scss, `.rq-dialog`).
 */
@Component({
  selector: 'app-modal',
  imports: [MatDialogModule, MatButtonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './modal.scss',
  template: `
    <ng-template #tpl>
      <header class="m-head">
        <div class="mh-t">
          <h2 mat-dialog-title>{{ heading() }}</h2>
          <ng-content select="[sub]" />
        </div>
        <ng-content select="[head]" />
        <button matIconButton type="button" class="m-x" (click)="closed.emit()" aria-label="close"><mat-icon svgIcon="close" /></button>
      </header>
      <mat-dialog-content class="m-body"><ng-content /></mat-dialog-content>
      <mat-dialog-actions class="m-foot" align="end"><ng-content select="[foot]" /></mat-dialog-actions>
    </ng-template>`,
})
export class Modal implements AfterViewInit, OnDestroy {
  readonly heading = input.required<string>();
  /** legacy flag: wide === size 'lg' */
  readonly wide = input(false);
  readonly size = input<ModalSize | null>(null);
  /** close when the backdrop is clicked */
  readonly dismissable = input(true);
  readonly closed = output<void>();

  protected readonly resolvedSize = computed<ModalSize>(() => this.size() ?? (this.wide() ? 'lg' : 'md'));
  private readonly tpl = viewChild.required<TemplateRef<unknown>>('tpl');
  private readonly dialog = inject(MatDialog);
  private ref?: MatDialogRef<unknown>;

  ngAfterViewInit(): void {
    const size = this.resolvedSize();
    this.ref = this.dialog.open(this.tpl(), {
      width: WIDTH[size],
      maxWidth: '98vw',
      height: size === 'full' ? '96vh' : undefined,
      maxHeight: '96vh',
      panelClass: ['rq-dialog', 'rq-dialog-' + size],
      disableClose: true, // Escape / backdrop are routed to (closed) so callers decide
      ariaLabel: this.heading(),
    });
    this.ref.backdropClick().subscribe(() => this.dismissable() && this.closed.emit());
    this.ref.keydownEvents().pipe(filter((e) => e.key === 'Escape')).subscribe((e) => { e.stopPropagation(); this.closed.emit(); });
  }
  ngOnDestroy(): void { this.ref?.close(); }
}
