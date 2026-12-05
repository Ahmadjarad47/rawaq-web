import { ChangeDetectionStrategy, Component, ElementRef, effect, inject, signal, viewChild } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Answer, Cell } from '../../../domain/planning/assistant-engine';
import { Alert, MATERIAL_UI, PageHead, Pill, TPipe } from '../../../shared/ui';
import { ASSISTANT_MESSAGES } from './assistant.i18n';
import { AssistantService } from './assistant.service';

interface Msg { id: number; role: 'user' | 'bot'; text?: string; answer?: Answer; pending?: boolean; error?: boolean; }

@Component({
  selector: 'app-assistant-page',
  imports: [PageHead, TPipe, Pill, Alert, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './assistant.page.html',
  styleUrl: './assistant.page.scss',
})
export default class Page {
  protected readonly i18n = inject(I18n);
  private readonly backend = inject(AssistantService);
  private seq = 0;

  protected readonly messages = signal<Msg[]>([]);
  protected readonly draft = signal('');
  protected readonly busy = signal(false);
  protected readonly quick = ['sales', 'customers', 'late', 'stock', 'profit', 'forecast', 'stages'];
  private readonly end = viewChild<ElementRef<HTMLElement>>('end');

  constructor() {
    this.i18n.add(ASSISTANT_MESSAGES);
    this.messages.set([{ id: ++this.seq, role: 'bot', text: 'assistant.welcome' }]);
    effect(() => {
      this.messages();
      const el = this.end()?.nativeElement;
      if (el) queueMicrotask(() => el.scrollIntoView({ block: 'end', behavior: 'smooth' }));
    });
  }

  private readonly colCache = new Map<number, string[]>();
  protected cols(n: number): string[] {
    let c = this.colCache.get(n);
    if (!c) { c = Array.from({ length: n }, (_, i) => 'c' + i); this.colCache.set(n, c); }
    return c;
  }
  protected cell(c: Cell): string { return typeof c === 'string' ? c : this.i18n.pick(c.ar, c.en); }
  protected pick(b: { ar: string; en: string }): string { return this.i18n.pick(b.ar, b.en); }
  protected qtext(k: string): string { return this.i18n.t('assistant.q.' + k); }
  protected ask(q: string): Promise<void> { return this.send(q); }
  protected onSubmit(ev: Event): void { ev.preventDefault(); void this.send(this.draft()); }
  protected onInput(ev: Event): void { this.draft.set((ev.target as HTMLInputElement).value); }
  protected clear(): void { this.messages.set([{ id: ++this.seq, role: 'bot', text: 'assistant.welcome' }]); }

  private async send(q: string): Promise<void> {
    const text = q.trim();
    if (!text || this.busy()) return;
    const pending: Msg = { id: ++this.seq, role: 'bot', pending: true };
    this.messages.update((l) => [...l, { id: ++this.seq, role: 'user', text }, pending]);
    this.draft.set('');
    this.busy.set(true);
    try {
      const answer = await this.backend.ask(text);
      this.messages.update((l) => l.map((m) => (m.id === pending.id ? { id: m.id, role: 'bot', answer } : m)));
    } catch {
      this.messages.update((l) => l.map((m) => (m.id === pending.id ? { id: m.id, role: 'bot', error: true } : m)));
    } finally { this.busy.set(false); }
  }
}
