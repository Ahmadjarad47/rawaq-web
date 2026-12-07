import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { Toast } from '../../../core/toast.service';
import { I18n } from '../../../core/i18n/i18n.service';
import { DATA_MODE } from '../../../data/data.config';
import { ApiError } from '../../../data/http/api-client';
import { Answer, Cell } from '../../../domain/planning/assistant-engine';
import { Alert, Confirm, MATERIAL_UI, PageHead, Pill, TPipe } from '../../../shared/ui';
import { AssistantApi } from './assistant.api';
import { ASSISTANT_MESSAGES } from './assistant.i18n';
import { AssistantStatus, ConversationDetail, ConversationSummary, MessageStatus, StreamEvent, ToolStatus } from './assistant.models';
import { AssistantService } from './assistant.service';
import { renderMarkdown } from './markdown';

interface ToolChip { key: string; label: string; state: ToolStatus }
interface ChatMsg {
  id: string;
  role: 'user' | 'bot';
  text?: string;
  /** safe HTML of `text` (renderMarkdown escapes everything first) */
  html?: string;
  /** i18n key of a built-in bot line (the welcome text) */
  key?: string;
  tools?: ToolChip[];
  /** waiting for / receiving the streamed answer */
  streaming?: boolean;
  status?: MessageStatus;
  error?: string;
  /** local rules-engine answer */
  answer?: Answer;
}
type Mode = 'loading' | 'server' | 'local';

const MAX_LEN = 2000;
const WELCOME = 'assistant.welcome';

@Component({
  selector: 'app-assistant-page',
  imports: [PageHead, TPipe, Pill, Alert, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './assistant.page.html',
  styleUrl: './assistant.page.scss',
})
export default class Page {
  protected readonly i18n = inject(I18n);
  private readonly local = inject(AssistantService);
  private readonly api = inject(AssistantApi);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  private seq = 0;
  private abort: AbortController | null = null;
  private stick = true;

  protected readonly maxLen = MAX_LEN;
  protected readonly mode = signal<Mode>('loading');
  protected readonly status = signal<AssistantStatus | null>(null);
  /** status lookup failed (not "disabled") */
  protected readonly statusError = signal<string | null>(null);
  protected readonly conversations = signal<ConversationSummary[]>([]);
  protected readonly hasMore = signal(false);
  private cursor: string | null = null;
  protected readonly activeId = signal<string | null>(null);
  protected readonly activeCount = signal(0);
  protected readonly messages = signal<ChatMsg[]>([{ id: 'w', role: 'bot', key: WELCOME }]);
  protected readonly draft = signal('');
  protected readonly busy = signal(false);
  protected readonly drawer = signal(false);
  protected readonly renamingId = signal<string | null>(null);
  protected readonly renameDraft = signal('');
  protected readonly quick = ['sales', 'customers', 'late', 'stock', 'profit', 'forecast', 'stages'];

  protected readonly disabledBanner = computed(() => this.mode() === 'local' && this.status()?.enabled === false);
  protected readonly remaining = computed(() => {
    const l = this.status()?.limits;
    return l ? Math.max(0, l.dailyQuestions - l.usedToday) : null;
  });
  protected readonly full = computed(() => {
    const l = this.status()?.limits;
    return this.mode() === 'server' && !!l && this.activeCount() >= l.maxQuestionsPerConversation;
  });
  protected readonly limitReached = computed(() => this.mode() === 'server' && this.remaining() === 0);
  protected readonly empty = computed(() => this.messages().length === 1 && this.messages()[0].key === WELCOME);
  protected readonly canSend = computed(() => {
    const t = this.draft().trim();
    return this.mode() !== 'loading' && !this.busy() && !!t && this.draft().length <= MAX_LEN && !this.limitReached() && !this.full();
  });

  private readonly logEl = viewChild<ElementRef<HTMLElement>>('log');
  private readonly renameEl = viewChild<ElementRef<HTMLInputElement>>('ri');

  constructor() {
    this.i18n.add(ASSISTANT_MESSAGES);
    inject(DestroyRef).onDestroy(() => this.abort?.abort());
    effect(() => {
      this.messages();
      const el = this.logEl()?.nativeElement;
      if (el && this.stick) queueMicrotask(() => (el.scrollTop = el.scrollHeight));
    });
    effect(() => { const el = this.renameEl()?.nativeElement; if (el) { el.focus(); el.select(); } });
    void this.init();
  }

  // ---- startup -------------------------------------------------------------------------------------------------

  private async init(): Promise<void> {
    if (DATA_MODE !== 'http') { this.mode.set('local'); return; } // demo builds have no server: rules engine only
    try {
      const s = await this.api.status();
      this.status.set(s);
      if (!s.enabled) { this.mode.set('local'); return; }
      this.mode.set('server');
      await this.loadList(true);
    } catch (e) {
      this.statusError.set(this.errMsg(e));
      this.mode.set('local');
    }
  }

  private async loadList(reset: boolean): Promise<void> {
    try {
      const p = await this.api.conversations(reset ? undefined : this.cursor ?? undefined);
      this.conversations.update((l) => (reset ? p.items : [...l, ...p.items.filter((i) => !l.some((x) => x.id === i.id))]));
      this.cursor = p.nextCursor;
      this.hasMore.set(p.hasMore && !!p.nextCursor);
    } catch (e) { this.toast.show(this.errMsg(e)); }
  }
  protected more(): void { void this.loadList(false); }

  private async refreshStatus(): Promise<void> {
    try { this.status.set(await this.api.status()); } catch { /* keep the previous numbers */ }
  }

  // ---- conversations ---------------------------------------------------------------------------------------------

  protected newChat(): void {
    if (this.busy()) return;
    this.activeId.set(null);
    this.activeCount.set(0);
    this.messages.set([{ id: 'w', role: 'bot', key: WELCOME }]);
    this.drawer.set(false);
    this.stick = true;
  }

  protected async select(c: ConversationSummary): Promise<void> {
    if (this.busy() || this.renamingId()) return;
    this.drawer.set(false);
    if (c.id === this.activeId()) return;
    try {
      const d = await this.api.get(c.id);
      this.activeId.set(d.id);
      this.activeCount.set(d.questionCount);
      this.messages.set(this.fromDetail(d));
      this.stick = true;
    } catch (e) { this.toast.show(this.errMsg(e)); }
  }

  private fromDetail(d: ConversationDetail): ChatMsg[] {
    const list: ChatMsg[] = [...d.messages].sort((a, b) => a.seq - b.seq).map((m) => ({
      id: m.id,
      role: m.role === 'user' ? 'user' as const : 'bot' as const,
      text: m.text,
      html: m.role === 'assistant' ? renderMarkdown(m.text) : undefined,
      tools: m.tools.map((t, i) => ({ key: `${m.id}:${i}`, label: t.label, state: t.denied ? 'denied' as const : t.ok ? 'done' as const : 'error' as const })),
      status: m.status,
      error: m.status === 'failed' ? this.i18n.t('assistant.failedMsg') : undefined,
    }));
    return list.length ? list : [{ id: 'w', role: 'bot', key: WELCOME }];
  }

  protected startRename(c: ConversationSummary, ev: Event): void {
    ev.stopPropagation();
    this.renamingId.set(c.id);
    this.renameDraft.set(c.title);
  }
  protected onRenameInput(ev: Event): void { this.renameDraft.set((ev.target as HTMLInputElement).value); }
  protected cancelRename(): void { this.renamingId.set(null); }
  protected async commitRename(c: ConversationSummary): Promise<void> {
    const title = this.renameDraft().trim();
    if (this.renamingId() !== c.id) return;
    this.renamingId.set(null);
    if (!title || title === c.title) return;
    try {
      const u = await this.api.rename(c.id, title);
      this.conversations.update((l) => l.map((x) => (x.id === c.id ? { ...x, ...u } : x)));
    } catch (e) { this.toast.show(this.errMsg(e)); }
  }

  protected async remove(c: ConversationSummary, ev: Event): Promise<void> {
    ev.stopPropagation();
    if (this.busy() || !(await this.confirm.ask(this.i18n.t('assistant.deleteConfirm')))) return;
    try {
      await this.api.remove(c.id);
      this.conversations.update((l) => l.filter((x) => x.id !== c.id));
      if (this.activeId() === c.id) this.newChat();
      this.toast.show(this.i18n.t('common.deleted'));
    } catch (e) { this.toast.show(this.errMsg(e)); }
  }

  // ---- template helpers ------------------------------------------------------------------------------------------

  private readonly colCache = new Map<number, string[]>();
  protected cols(n: number): string[] {
    let c = this.colCache.get(n);
    if (!c) { c = Array.from({ length: n }, (_, i) => 'c' + i); this.colCache.set(n, c); }
    return c;
  }
  protected cell(c: Cell): string { return typeof c === 'string' ? c : this.i18n.pick(c.ar, c.en); }
  protected pick(b: { ar: string; en: string }): string { return this.i18n.pick(b.ar, b.en); }
  protected qtext(k: string): string { return this.i18n.t('assistant.q.' + k); }
  protected onScroll(ev: Event): void {
    const el = ev.target as HTMLElement;
    this.stick = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  }
  protected toggleDrawer(): void { this.drawer.update((v) => !v); }

  // ---- composer ----------------------------------------------------------------------------------------------------

  protected ask(q: string): Promise<void> { return this.send(q); }
  protected onSubmit(ev: Event): void { ev.preventDefault(); void this.send(this.draft()); }
  protected onInput(ev: Event): void { this.draft.set((ev.target as HTMLTextAreaElement).value); }
  /** Enter sends, Shift+Enter inserts a newline (not while an IME composition is open) */
  protected onKey(ev: KeyboardEvent): void {
    if (ev.key !== 'Enter' || ev.shiftKey || ev.isComposing) return;
    ev.preventDefault();
    void this.send(this.draft());
  }
  protected stop(): void { this.abort?.abort(); }
  protected clear(): void { this.newChat(); }

  private send(q: string): Promise<void> {
    const text = q.trim();
    if (!text || this.busy() || text.length > MAX_LEN) return Promise.resolve();
    if (this.mode() === 'server') return this.sendServer(text);
    if (this.mode() === 'local') return this.sendLocal(text);
    return Promise.resolve();
  }

  private patch(id: string, fn: (m: ChatMsg) => ChatMsg): void {
    this.messages.update((l) => l.map((m) => (m.id === id ? fn(m) : m)));
  }
  private begin(text: string): string {
    const bot: ChatMsg = { id: `b${++this.seq}`, role: 'bot', text: '', html: '', tools: [], streaming: true };
    this.messages.update((l) => [...(this.empty() ? [] : l), { id: `u${++this.seq}`, role: 'user', text }, bot]);
    this.draft.set('');
    this.busy.set(true);
    this.stick = true;
    return bot.id;
  }

  private async sendLocal(text: string): Promise<void> {
    const id = this.begin(text);
    try {
      const answer = await this.local.ask(text);
      this.patch(id, (m) => ({ id: m.id, role: 'bot', answer }));
    } catch {
      this.patch(id, (m) => ({ id: m.id, role: 'bot', error: this.i18n.t('assistant.error') }));
    } finally { this.busy.set(false); }
  }

  private async sendServer(text: string): Promise<void> {
    const id = this.begin(text);
    const ac = (this.abort = new AbortController());
    try {
      let cid = this.activeId();
      if (!cid) {
        const c = await this.api.create(text.length > 60 ? text.slice(0, 60) : text);
        cid = c.id;
        this.activeId.set(cid);
        this.activeCount.set(0);
        this.conversations.update((l) => [c, ...l.filter((x) => x.id !== c.id)]);
      }
      let ended = false;
      for await (const ev of this.api.ask(cid, text, ac.signal)) ended = this.apply(id, ev) || ended;
      if (!ended) this.patch(id, (m) => ({ ...m, streaming: false, status: 'interrupted' }));
    } catch (e) {
      if (ac.signal.aborted) this.patch(id, (m) => ({ ...m, streaming: false, status: 'interrupted' }));
      else this.patch(id, (m) => ({ ...m, streaming: false, error: this.errMsg(e) }));
    } finally {
      this.abort = null;
      this.busy.set(false);
      void this.refreshStatus();
      void this.refreshActive();
    }
  }

  /** applies one stream event to the pending answer; true when it ended the stream (done / error) */
  private apply(id: string, ev: StreamEvent): boolean {
    switch (ev.type) {
      case 'tool':
        this.patch(id, (m) => {
          const key = ev.callId || ev.name;
          const tools = [...(m.tools ?? [])];
          const i = tools.findIndex((t) => t.key === key);
          const chip: ToolChip = { key, label: ev.label || ev.name, state: ev.status };
          if (i < 0) tools.push(chip); else tools[i] = chip;
          return { ...m, tools };
        });
        return false;
      case 'delta':
        this.patch(id, (m) => { const text = (m.text ?? '') + ev.text; return { ...m, text, html: renderMarkdown(text) }; });
        return false;
      case 'done':
        this.patch(id, (m) => ({ ...m, streaming: false, status: ev.status === 'failed' ? 'failed' : ev.status === 'interrupted' ? 'interrupted' : 'complete' }));
        return true;
      case 'error':
        this.patch(id, (m) => ({ ...m, streaming: false, error: ev.detail || ev.title || this.i18n.t('assistant.error') }));
        return true;
      default:
        return false;
    }
  }

  /** after a turn: the server owns the numbers (count, title, order) */
  private async refreshActive(): Promise<void> {
    const cid = this.activeId();
    if (!cid) return;
    await this.loadList(true);
    const c = this.conversations().find((x) => x.id === cid);
    if (c) this.activeCount.set(c.questionCount);
  }

  private errMsg(e: unknown): string {
    if (e instanceof ApiError) return e.detail || e.title || this.i18n.t('assistant.error');
    return this.i18n.t('assistant.error');
  }
}
