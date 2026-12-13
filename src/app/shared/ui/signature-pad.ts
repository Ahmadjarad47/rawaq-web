import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, afterNextRender, input, output, signal, viewChild } from '@angular/core';
import { MIN_SIGNATURE_INK, inkRatio } from '../../domain/files/files';

/**
 * `<app-signature-pad>`: a drawing surface for a signature (finger, pen or mouse, through pointer events). The canvas keeps a device-pixel backing store (at most 2.5x, so the PNG stays under
 * the server's 2000 x 1200) and draws smooth strokes in the ink colour on a transparent background. `toDataUrl()` gives the PNG for `POST /files/signatures`; `empty()` is true until there
 * is enough ink (the server checks 0.2 % again). No Material: usable by the admin, the technician app (part 17) and a public page.
 */
@Component({
  selector: 'app-signature-pad',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pad" [style.height.px]="height()">
      <canvas #canvas [attr.aria-label]="label()" role="img" (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up($event)" (pointercancel)="up($event)" (pointerleave)="up($event)"></canvas>
      <span class="line" aria-hidden="true"></span>
      @if (empty()) { <span class="hint" aria-hidden="true">{{ hint() }}</span> }
    </div>`,
  styles: [`
    :host { display: block; }
    .pad { position: relative; border: 1px dashed var(--line); border-radius: 12px; background: var(--on-dark); touch-action: none; overflow: hidden; }
    canvas { position: absolute; inset: 0; width: 100%; height: 100%; cursor: crosshair; touch-action: none; }
    .line { position: absolute; inset-inline: 24px; bottom: 28%; border-bottom: 1px solid var(--mut); opacity: .35; pointer-events: none; }
    .hint { position: absolute; inset-inline: 0; top: 40%; text-align: center; color: var(--mut); pointer-events: none; font-size: 14px; }
  `],
})
export class SignaturePad implements OnDestroy {
  readonly height = input(220);
  readonly label = input('signature');
  readonly hint = input('');
  /** the stroke colour (the PNG keeps it; dark so it reads on paper and in both themes' viewers) */
  readonly ink = input('#1f2a37');
  readonly changed = output<boolean>();
  readonly empty = signal(true);

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private ctx: CanvasRenderingContext2D | null = null;
  private drawing = false;
  private last: { x: number; y: number } | null = null;
  private scale = 1;
  private resize?: ResizeObserver;

  constructor() {
    afterNextRender(() => {
      this.setup();
      if (typeof ResizeObserver !== 'undefined') {
        this.resize = new ResizeObserver(() => { if (this.empty()) this.setup(); });
        this.resize.observe(this.canvas().nativeElement);
      }
    });
  }
  ngOnDestroy(): void { this.resize?.disconnect(); }

  private setup(): void {
    const el = this.canvas().nativeElement;
    this.scale = Math.min(2.5, Math.max(1, globalThis.devicePixelRatio || 1));
    el.width = Math.max(1, Math.round(el.clientWidth * this.scale));
    el.height = Math.max(1, Math.round(el.clientHeight * this.scale));
    this.ctx = el.getContext('2d');
    if (!this.ctx) return;
    this.ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';
    this.ctx.lineWidth = 2.6;
    this.ctx.strokeStyle = this.ink();
  }

  private point(e: PointerEvent): { x: number; y: number } {
    const r = this.canvas().nativeElement.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  protected down(e: PointerEvent): void {
    if (!this.ctx) this.setup();
    e.preventDefault();
    this.canvas().nativeElement.setPointerCapture?.(e.pointerId);
    this.drawing = true;
    this.last = this.point(e);
    this.ctx?.beginPath();
    this.ctx?.arc(this.last.x, this.last.y, 1.2, 0, Math.PI * 2);
    this.ctx?.fill();
  }

  protected move(e: PointerEvent): void {
    if (!this.drawing || !this.ctx || !this.last) return;
    e.preventDefault();
    const p = this.point(e);
    const mid = { x: (this.last.x + p.x) / 2, y: (this.last.y + p.y) / 2 };
    this.ctx.beginPath();
    this.ctx.moveTo(this.last.x, this.last.y);
    this.ctx.quadraticCurveTo(this.last.x, this.last.y, mid.x, mid.y);
    this.ctx.lineTo(p.x, p.y);
    this.ctx.stroke();
    this.last = p;
  }

  protected up(e: PointerEvent): void {
    if (!this.drawing) return;
    this.drawing = false;
    this.last = null;
    this.canvas().nativeElement.releasePointerCapture?.(e.pointerId);
    const was = this.empty();
    this.empty.set(this.ratio() < MIN_SIGNATURE_INK);
    if (was !== this.empty()) this.changed.emit(!this.empty());
  }

  /** the share of the pad that is ink */
  ratio(): number {
    const el = this.canvas().nativeElement;
    const data = this.ctx?.getImageData(0, 0, el.width, el.height).data;
    return data ? inkRatio(data) : 0;
  }

  clear(): void {
    const el = this.canvas().nativeElement;
    this.ctx?.clearRect(0, 0, el.width / this.scale, el.height / this.scale);
    const was = this.empty();
    this.empty.set(true);
    if (!was) this.changed.emit(false);
  }

  /** the drawing as a PNG data URL (transparent background) */
  toDataUrl(): string { return this.canvas().nativeElement.toDataURL('image/png'); }
}
