import { Injector, afterNextRender } from '@angular/core';

type VtDocument = Document & { startViewTransition?: (cb: () => Promise<void> | void) => { finished: Promise<void> } };

/**
 * Runs `update` (a state change that re-renders a list) inside a View Transition so cards that stay glide to their
 * new place and removed/added ones fade. Items are matched by `view-transition-name`, set dynamically from
 * `data-vt` on each element matching `selector`. Falls back to a plain update when unsupported or reduced motion.
 */
export function morphList(host: HTMLElement, selector: string, update: () => void, injector: Injector, reduced: boolean): void {
  const doc = document as VtDocument;
  if (!doc.startViewTransition || reduced) { update(); return; }
  const name = () => host.querySelectorAll<HTMLElement>(selector).forEach((el) => { const id = el.dataset['vt']; if (id) el.style.viewTransitionName = 'vt-' + id.replace(/[^\w-]/g, '_'); });
  const clear = () => {
    host.querySelectorAll<HTMLElement>(selector).forEach((el) => el.style.removeProperty('view-transition-name'));
    document.documentElement.classList.remove('vt-list');
  };
  document.documentElement.classList.add('vt-list');
  name();
  const t = doc.startViewTransition(() => new Promise<void>((resolve) => {
    update();
    // resolve once Angular has rendered the new state (timeout guards updates that change nothing)
    const guard = setTimeout(resolve, 400);
    afterNextRender(() => { clearTimeout(guard); name(); resolve(); }, { injector });
  }));
  t.finished.then(clear, clear);
}
