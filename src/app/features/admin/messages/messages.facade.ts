import { Injectable, inject, signal } from '@angular/core';
import { ApiError } from '../../../data/http/api-client';
import { MessagingApi } from '../../../data/http/messaging.api';
import { ServerPager } from '../../../data/server-pager';
import { EMPTY_MESSAGE_QUERY, MessageDetail, MessageQuery, MessageRow, MessageTemplate, TemplateSave } from '../../../domain/messaging/messaging';

/** a 412 / 409 / 404 means the row changed under us: re-read the page, then let the caller tell the user */
const reloadOnConflict = async <T>(run: () => Promise<T>, reload: () => Promise<void>): Promise<T> => {
  try { return await run(); } catch (e) {
    if (e instanceof ApiError && [404, 409, 412, 428].includes(e.status)) await reload().catch(() => undefined);
    throw e;
  }
};

/** The outbound messages log: one server page at a time (filters in the pager's query), commands with the row's `version` as If-Match. */
@Injectable({ providedIn: 'root' })
export class MessagesFacade {
  private readonly api = inject(MessagingApi);
  readonly pager = new ServerPager<MessageRow, MessageQuery>((q, page, size) => this.api.messages(q, page, size), { ...EMPTY_MESSAGE_QUERY }, { pageSize: 25 });
  private opened = false;

  loaded(): boolean { return this.opened; }
  async openList(): Promise<void> { this.opened = true; await this.pager.reload(); }
  /** live `messages` events */
  refresh(): Promise<void> { return this.pager.reload(); }

  detail(id: string): Promise<MessageDetail> { return this.api.message(id); }
  private async command(row: { id: string; version: string }, run: (id: string, v: string) => Promise<MessageDetail>): Promise<MessageDetail> {
    const d = await reloadOnConflict(() => run(row.id, row.version), () => this.pager.reload());
    await this.pager.reload();
    return d;
  }
  markSent(row: { id: string; version: string }): Promise<MessageDetail> { return this.command(row, (i, v) => this.api.markSent(i, v)); }
  cancel(row: { id: string; version: string }): Promise<MessageDetail> { return this.command(row, (i, v) => this.api.cancel(i, v)); }
  retry(row: { id: string; version: string }): Promise<MessageDetail> { return this.command(row, (i, v) => this.api.retry(i, v)); }
}

/** message templates (setup/templates; read-only for the template filter of the log) */
@Injectable({ providedIn: 'root' })
export class TemplatesFacade {
  private readonly api = inject(MessagingApi);
  readonly items = signal<MessageTemplate[]>([]);
  readonly loadedOnce = signal(false);
  private p?: Promise<void>;

  loaded(): boolean { return this.loadedOnce(); }
  load(): Promise<void> { return (this.p ??= this.refresh().catch((e) => { this.p = undefined; throw e; })); }
  async refresh(): Promise<void> { this.items.set(await this.api.templates()); this.loadedOnce.set(true); }
  /** the name people read; the code only while the templates are not loaded (or the template is gone) */
  nameOf(code: string | null, lang: string): string { const t = this.byCode(code); return (lang === 'ar' ? t?.name.ar : t?.name.en) || code || ''; }
  byCode(code: string | null): MessageTemplate | undefined { return this.items().find((t) => t.code === code); }

  /** PUT + If-Match; the server's answer replaces the stored template. A 412 re-reads the list. */
  async save(t: MessageTemplate, body: TemplateSave): Promise<MessageTemplate> {
    const saved = await reloadOnConflict(() => this.api.saveTemplate(t.code, body, t.version), () => this.refresh());
    this.items.update((l) => l.map((x) => (x.code === saved.code ? saved : x)));
    return saved;
  }
}
