import { Injectable, inject } from '@angular/core';
import { TokenRefresher } from '../../../core/auth/auth.interceptor';
import { TokenStore } from '../../../core/auth/token-store';
import { ApiClient, ApiError } from '../../../data/http/api-client';
import { AssistantStatus, ConversationDetail, ConversationPage, ConversationSummary, StreamEvent } from './assistant.models';
import { SseParser, toStreamEvent } from './sse-parser';

const BASE = '/assistant';

/** `/api/v1/assistant/*`. REST goes through ApiClient (auth interceptor, ETag, problem+json); the POST event stream uses fetch. */
@Injectable({ providedIn: 'root' })
export class AssistantApi {
  private readonly api = inject(ApiClient);
  private readonly tokens = inject(TokenStore);
  private readonly refresher = inject(TokenRefresher);

  status(): Promise<AssistantStatus> { return this.api.get<AssistantStatus>(`${BASE}/status`); }

  conversations(after?: string, limit = 50): Promise<ConversationPage> {
    return this.api.get<ConversationPage>(`${BASE}/conversations`, { after, limit });
  }

  create(title?: string): Promise<ConversationSummary> { return this.api.post<ConversationSummary>(`${BASE}/conversations`, title ? { title } : {}); }

  async get(id: string): Promise<ConversationDetail> {
    return (await this.api.request<ConversationDetail>('GET', `${BASE}/conversations/${encodeURIComponent(id)}`)).body;
  }

  /** the current ETag is read first so the If-Match always matches what the server holds */
  async rename(id: string, title: string): Promise<ConversationSummary> {
    const r = await this.api.request<ConversationDetail>('GET', `${BASE}/conversations/${encodeURIComponent(id)}`);
    return this.api.patch<ConversationSummary>(`${BASE}/conversations/${encodeURIComponent(id)}`, { title }, { ifMatch: r.etag ?? r.body.version });
  }

  async remove(id: string): Promise<void> {
    const r = await this.api.request<ConversationDetail>('GET', `${BASE}/conversations/${encodeURIComponent(id)}`);
    await this.api.delete(`${BASE}/conversations/${encodeURIComponent(id)}`, { ifMatch: r.etag ?? r.body.version });
  }

  /**
   * Sends a question and yields the typed SSE events as they arrive. Aborting `signal` cancels the request
   * (the generator then ends with an AbortError). A non-2xx answer throws ApiError built from the problem+json.
   */
  async *ask(conversationId: string, text: string, signal: AbortSignal): AsyncGenerator<StreamEvent, void, void> {
    const url = this.api.url(`${BASE}/conversations/${encodeURIComponent(conversationId)}/messages`);
    const open = (): Promise<Response> =>
      fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          ...(this.tokens.token() ? { Authorization: `Bearer ${this.tokens.token()}` } : {}),
        },
        body: JSON.stringify({ text }),
        credentials: 'same-origin',
        signal,
      });

    let res = await open();
    if (res.status === 401 && (await this.refresher.refresh())) res = await open(); // same refresh path as the HTTP interceptor
    if (!res.ok) throw await problemFrom(res);
    if (!res.body) throw new ApiError(res.status, 'Client.NoBody', '', '');

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    const parser = new SseParser();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        for (const f of parser.push(decoder.decode(value, { stream: true }))) {
          const ev = toStreamEvent(f);
          if (ev) yield ev;
        }
      }
      for (const f of [...parser.push(decoder.decode()), ...parser.flush()]) {
        const ev = toStreamEvent(f);
        if (ev) yield ev;
      }
    } finally {
      void reader.cancel().catch(() => undefined);
    }
  }
}

async function problemFrom(res: Response): Promise<ApiError> {
  let b: Record<string, unknown> = {};
  try { const j: unknown = await res.json(); if (typeof j === 'object' && j !== null) b = j as Record<string, unknown>; } catch { /* not json */ }
  return new ApiError(
    res.status,
    typeof b['code'] === 'string' ? b['code'] : `Http.${res.status}`,
    typeof b['title'] === 'string' ? b['title'] : res.statusText,
    typeof b['detail'] === 'string' ? b['detail'] : '',
    b,
  );
}
