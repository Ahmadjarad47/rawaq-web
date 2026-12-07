import { StreamEvent } from './assistant.models';

export interface SseFrame { event: string; data: string }

/**
 * Incremental Server-Sent-Events frame parser (pure, no DOM). Feed it decoded text chunks as they arrive;
 * `push` returns the frames completed so far. Handles frames split across chunks, CRLF / CR line ends,
 * `: ping` comment lines (ignored), multi-line `data:` and the optional single space after the colon.
 */
export class SseParser {
  private buf = '';

  push(chunk: string): SseFrame[] {
    this.buf += chunk;
    // a lone trailing \r may be the first half of \r\n: keep it for the next chunk
    const tail = this.buf.endsWith('\r') ? '\r' : '';
    const body = (tail ? this.buf.slice(0, -1) : this.buf).replace(/\r\n?/g, '\n');
    const parts = body.split('\n\n');
    this.buf = (parts.pop() ?? '') + tail;
    const out: SseFrame[] = [];
    for (const p of parts) { const f = parseFrame(p); if (f) out.push(f); }
    return out;
  }

  /** end of stream: a final frame without its terminating blank line */
  flush(): SseFrame[] {
    const rest = this.buf.replace(/\r\n?/g, '\n');
    this.buf = '';
    const f = rest.trim() ? parseFrame(rest) : null;
    return f ? [f] : [];
  }
}

function parseFrame(raw: string): SseFrame | null {
  let event = 'message';
  let hasField = false;
  const data: string[] = [];
  for (const line of raw.split('\n')) {
    if (!line || line.startsWith(':')) continue;
    const i = line.indexOf(':');
    const field = i < 0 ? line : line.slice(0, i);
    let value = i < 0 ? '' : line.slice(i + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') { event = value; hasField = true; }
    else if (field === 'data') { data.push(value); hasField = true; }
  }
  return hasField ? { event, data: data.join('\n') } : null;
}

const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** a frame -> a typed stream event; unknown event names and malformed JSON give null (skipped) */
export function toStreamEvent(f: SseFrame): StreamEvent | null {
  let d: Record<string, unknown>;
  try {
    const j: unknown = JSON.parse(f.data);
    if (typeof j !== 'object' || j === null) return null;
    d = j as Record<string, unknown>;
  } catch { return null; }
  switch (f.event) {
    case 'start':
      return { type: 'start', conversationId: str(d['conversationId']), userMessageId: str(d['userMessageId']), assistantMessageId: str(d['assistantMessageId']) };
    case 'tool': {
      const s = str(d['status']);
      const status = s === 'done' || s === 'error' || s === 'denied' ? s : 'running';
      return { type: 'tool', callId: str(d['callId']), name: str(d['name']), label: str(d['label']), status, ms: typeof d['ms'] === 'number' ? d['ms'] : undefined };
    }
    case 'delta':
      return { type: 'delta', text: str(d['text']) };
    case 'done': {
      const u = (typeof d['usage'] === 'object' && d['usage'] !== null ? d['usage'] : {}) as Record<string, unknown>;
      return {
        type: 'done', assistantMessageId: str(d['assistantMessageId']), status: str(d['status'], 'complete'), stopReason: str(d['stopReason']),
        usage: { inputTokens: num(u['inputTokens']), outputTokens: num(u['outputTokens']), cacheReadTokens: num(u['cacheReadTokens']), cacheWriteTokens: num(u['cacheWriteTokens']) },
      };
    }
    case 'error':
      return { type: 'error', code: str(d['code']), title: str(d['title']), detail: str(d['detail']) };
    default:
      return null;
  }
}
