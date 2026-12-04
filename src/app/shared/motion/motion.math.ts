/** Pure motion math — no DOM, no Angular. Unit-tested in motion.math.spec.ts. */

export const REVEAL_STEP_MS = 60;
export const REVEAL_CAP = 8;
/** time after which reveal helper classes are removed (longest reveal transition incl. underline delay) */
export const REVEAL_SETTLE_MS = 1000;

/** Delay of the i-th item in a staggered group: `step` ms apart, never more than `cap` steps. */
export function staggerDelay(index: number, step = REVEAL_STEP_MS, cap = REVEAL_CAP): number {
  const i = Number.isFinite(index) ? Math.max(0, Math.floor(index)) : 0;
  return Math.min(i, Math.max(1, cap) - 1) * step;
}

export function clamp01(n: number): number { return n < 0 ? 0 : n > 1 ? 1 : Number.isFinite(n) ? n : 0; }

/** Linear progress of a tween, 0..1. A zero/negative duration is already finished. */
export function progress(elapsedMs: number, durationMs: number): number {
  return durationMs <= 0 ? 1 : clamp01(elapsedMs / durationMs);
}

export function easeOutCubic(t: number): number { const u = 1 - clamp01(t); return 1 - u * u * u; }
export function easeInOutCubic(t: number): number { const x = clamp01(t); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }

export function tweenValue(from: number, to: number, t: number): number { return from + (to - from) * clamp01(t); }

/** value shown at `elapsedMs` of an eased count-up from `from` to `to` */
export function countAt(from: number, to: number, elapsedMs: number, durationMs: number): number {
  return tweenValue(from, to, easeOutCubic(progress(elapsedMs, durationMs)));
}

/** Split text on whitespace into words (never into letters — Arabic joining must stay intact). */
export function splitWords(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

/** Page scroll as a 0..1 ratio. */
export function scrollRatio(scrollTop: number, scrollHeight: number, clientHeight: number): number {
  const max = scrollHeight - clientHeight;
  return max <= 0 ? 0 : clamp01(scrollTop / max);
}

export interface Box { left: number; top: number; width: number; height: number; }

/**
 * `clip-path: inset(...)` that reveals exactly `box` inside a `container` (physical px, so it is the same in
 * RTL and LTR). Used by the sliding nav pill: animating clip-path avoids distorting the pill like scaleX would.
 */
export function insetFor(box: Box, container: { width: number; height: number }, radius = 99): string {
  const r = Math.max(0, Math.round(container.width - box.left - box.width));
  const b = Math.max(0, Math.round(container.height - box.top - box.height));
  return `inset(${Math.round(box.top)}px ${r}px ${b}px ${Math.round(box.left)}px round ${radius}px)`;
}

/** Tilt angles (deg) for a pointer at normalised position px,py (0..1 within the element). */
export function tiltAngles(px: number, py: number, max: number): { rx: number; ry: number } {
  const x = clamp01(px), y = clamp01(py);
  return { rx: round2((0.5 - y) * 2 * max), ry: round2((x - 0.5) * 2 * max) };
}

export function round2(n: number): number { return Math.round(n * 100) / 100; }

/** Direction of a wizard step change: forward when moving to a higher step. */
export function stepDirection(from: number, to: number): 'fwd' | 'back' { return to >= from ? 'fwd' : 'back'; }
