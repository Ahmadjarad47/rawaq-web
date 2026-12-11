/**
 * Opens a WhatsApp link in a new tab. When the link has to be fetched first, the tab is opened synchronously (inside the click) and pointed at the
 * link afterwards, so the browser's pop-up blocker does not swallow it. Returns false when there was no link.
 */
export async function openWhatsApp(link: string | null | Promise<string | null>): Promise<boolean> {
  if (typeof link === 'string') { window.open(link, '_blank', 'noopener'); return true; }
  if (link === null) return false;
  const tab = window.open('about:blank', '_blank');
  let url: string | null = null;
  try { url = await link; } catch (e) { tab?.close(); throw e; }
  if (!url) { tab?.close(); return false; }
  if (tab) { tab.opener = null; tab.location.href = url; } else window.open(url, '_blank', 'noopener');
  return true;
}
