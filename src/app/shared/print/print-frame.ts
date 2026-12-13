/**
 * Prints a document on its own page: the markup goes into a hidden same-origin iframe with only the fonts and the
 * document's CSS, so nothing of the app shell (sidebar, dialog overlay, theme) shapes the printed page. The page is
 * A4 with no browser margins (Chrome then drops its date/title/URL header and footer); the document sets its own padding.
 */

/** the site fonts (same files and ranges as styles/_fonts.scss), so the print matches the screen */
const FONT_FACES = (() => {
  const ar = 'U+0600-06FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FEFC';
  const lat = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2212,U+FEFF';
  const face = (family: string, weight: string, file: string, range: string): string =>
    `@font-face{font-family:'${family}';font-weight:${weight};font-display:block;src:url('/fonts/${file}.woff2') format('woff2');unicode-range:${range}}`;
  return [
    face('Tajawal', '400', 'tajawal-400-ar', ar), face('Tajawal', '500', 'tajawal-500-ar', ar), face('Tajawal', '700', 'tajawal-700-ar', ar),
    face('Tajawal', '400', 'tajawal-400-lat', lat), face('Tajawal', '500', 'tajawal-500-lat', lat), face('Tajawal', '700', 'tajawal-700-lat', lat),
    face('Noto Kufi Arabic', '400 800', 'kufi-ar', ar), face('Noto Kufi Arabic', '100 900', 'kufi-lat', lat),
  ].join('');
})();

const escapeText = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export interface PrintOptions {
  /** the tab/document title (some browsers use it as the default PDF file name) */
  title: string;
  dir: 'rtl' | 'ltr';
  lang: string;
  /** the document's own CSS (the page box is already A4 with no margins) */
  css: string;
}

/** builds the standalone HTML page that is printed */
export const printPage = (bodyHtml: string, o: PrintOptions): string =>
  `<!doctype html><html lang="${o.lang}" dir="${o.dir}"><head><meta charset="utf-8"><title>${escapeText(o.title)}</title>` +
  `<style>${FONT_FACES}@page{size:A4;margin:0}*{box-sizing:border-box}html,body{margin:0;background:#fff;color:#1c1c1a;` +
  `-webkit-print-color-adjust:exact;print-color-adjust:exact;font:400 13px/1.6 'Tajawal','Segoe UI',Tahoma,sans-serif}${o.css}</style>` +
  `</head><body>${bodyHtml}</body></html>`;

/** prints the markup on its own A4 page and removes the frame afterwards; resolves once the print dialog was opened */
export const printHtml = async (bodyHtml: string, o: PrintOptions): Promise<void> => {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0';
  document.body.appendChild(frame);
  const win = frame.contentWindow!;
  const doc = win.document;
  doc.open();
  doc.write(printPage(bodyHtml, o));
  doc.close();
  // wait for the Arabic/Latin fonts (and any image), or the first print would fall back to a system font
  const fonts = doc.fonts
    ? Promise.all(["400 13px 'Tajawal'", "700 13px 'Tajawal'", "700 20px 'Noto Kufi Arabic'"].map((f) => doc.fonts.load(f, 'رواق Rawaq 0'))).then(() => doc.fonts.ready)
    : Promise.resolve();
  await Promise.race([
    Promise.all([fonts, ...Array.from(doc.images, (img) => img.decode().catch(() => undefined))]),
    new Promise((r) => setTimeout(r, 3000)),
  ]);
  const remove = (): void => { frame.remove(); };
  win.addEventListener('afterprint', () => setTimeout(remove, 100), { once: true });
  setTimeout(remove, 120_000);
  win.focus();
  win.print();
};
