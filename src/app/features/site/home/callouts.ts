import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface CalloutAnchor { id: string; x: number; y: number; visible: boolean; }

/** unit direction of a callout: away from the screen centre (+1 right / -1 left, +1 down / -1 up) */
export function calloutDir(x: number, y: number, w: number, h: number): { sx: 1 | -1; sy: 1 | -1 } {
  return { sx: x >= w / 2 ? 1 : -1, sy: y >= h / 2 ? 1 : -1 };
}

/**
 * Dot + thin leader line (diagonal, then horizontal) + short label pinned to projected 3D points.
 * Positioned with a transform from CSS variables only, so moving anchors never trigger layout.
 */
@Component({
  selector: 'app-callouts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (a of items(); track a.id) {
      <div class="co" [class.vis]="a.visible" [class.l]="a.sx < 0" [class.u]="a.sy < 0"
           [style.--x.px]="a.x" [style.--y.px]="a.y" aria-hidden="true">
        <i class="dot"></i>
        <svg class="ln" width="64" height="26" viewBox="0 0 64 26" fill="none">
          <path d="M0 0 L18 18 H64" vector-effect="non-scaling-stroke" />
        </svg>
        <span class="lb" dir="auto">{{ labels()[a.id] ?? a.id }}</span>
      </div>
    }
  `,
  styles: [`
    :host { position: absolute; inset: 0; pointer-events: none; z-index: 1; color: #F2EDE4; overflow: hidden; }
    .co { position: absolute; left: 0; top: 0; transform: translate(var(--x, 0px), var(--y, 0px)); opacity: 0; transition: opacity .35s linear; will-change: transform, opacity; direction: ltr; }
    .co.vis { opacity: 1; }
    .dot { position: absolute; left: -3px; top: -3px; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
    .ln { position: absolute; left: 0; top: 0; overflow: visible; }
    .ln path { stroke: currentColor; stroke-width: 1; opacity: .8; }
    .lb { position: absolute; left: 70px; top: 18px; translate: 0 -50%; white-space: nowrap; font: 600 .78rem/1 var(--fb, sans-serif); letter-spacing: .04em; text-shadow: 0 2px 16px rgba(0, 0, 0, .6); unicode-bidi: isolate; direction: ltr; }
    /* mirrored: line goes left, label sits to the left of the line end */
    .co.l .ln { scale: -1 1; transform-origin: 0 0; }
    .co.l .lb { left: auto; right: 70px; }
    .co.u .ln { scale: 1 -1; transform-origin: 0 0; }
    .co.u .lb { top: -18px; }
    .co.l.u .ln { scale: -1 -1; }
    @media (prefers-reduced-motion: reduce) { .co { transition: none; } }
  `],
})
export class Callouts {
  readonly anchors = input<CalloutAnchor[]>([]);
  readonly labels = input<Record<string, string>>({});
  /** viewport size is read lazily so SSR never touches window */
  protected readonly items = computed(() => {
    const w = typeof window === 'undefined' ? 1440 : window.innerWidth;
    const h = typeof window === 'undefined' ? 900 : window.innerHeight;
    return this.anchors().map(a => ({ ...a, ...calloutDir(a.x, a.y, w, h) }));
  });
}
