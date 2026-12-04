/**
 * Copies each column header's text onto its body cells as `data-label`, for every `.tbl table` under `root`,
 * and keeps doing so as tables render or change. On phones the CSS stacks each row into a card and shows
 * the label beside the value (see `.tbl` in styles/_base.scss), so no template has to repeat its headers.
 * Returns a function that stops observing.
 */
export function autoLabelTables(root: HTMLElement): () => void {
  let queued = false;
  const run = (): void => {
    queued = false;
    for (const table of Array.from(root.querySelectorAll<HTMLTableElement>('.tbl table'))) labelTable(table);
  };
  const schedule = (): void => { if (!queued) { queued = true; requestAnimationFrame(run); } };
  const mo = new MutationObserver(schedule);
  mo.observe(root, { childList: true, subtree: true, characterData: true });
  run();
  return () => mo.disconnect();
}

function labelTable(table: HTMLTableElement): void {
  const headRow = table.tHead?.rows[table.tHead.rows.length - 1];
  if (!headRow) return;
  // expand colspans so header index i lines up with body cell index i
  const labels: string[] = [];
  for (const th of Array.from(headRow.cells)) {
    const text = (th.textContent ?? '').replace(/\s+/g, ' ').trim();
    for (let k = 0; k < th.colSpan; k++) labels.push(text);
  }
  for (const body of Array.from(table.tBodies)) {
    for (const tr of Array.from(body.rows)) {
      let i = 0;
      for (const td of Array.from(tr.cells)) {
        const label = labels[i] ?? '';
        if (td.getAttribute('data-label') !== label) td.setAttribute('data-label', label);
        i += td.colSpan;
      }
    }
  }
}
