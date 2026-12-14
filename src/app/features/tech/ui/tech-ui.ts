import { Injectable, signal } from '@angular/core';

/** a short message at the bottom of the technician app (the admin `Toast` is Material and provided by the admin route only) */
@Injectable({ providedIn: 'root' })
export class TechToast {
  readonly message = signal<string | null>(null);
  private timer: ReturnType<typeof setTimeout> | null = null;

  show(msg: string, ms = 2600): void {
    this.message.set(msg);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.message.set(null), ms);
  }
}

export interface AskState { text: string; yes: string; no: string; danger: boolean; resolve: (ok: boolean) => void }

/** a confirm sheet the tech shell renders (one at a time): `await dialog.ask(text)` */
@Injectable({ providedIn: 'root' })
export class TechDialog {
  readonly state = signal<AskState | null>(null);

  ask(text: string, o: { yes: string; no: string; danger?: boolean }): Promise<boolean> {
    this.state()?.resolve(false);
    return new Promise<boolean>((resolve) => this.state.set({ text, yes: o.yes, no: o.no, danger: !!o.danger, resolve }));
  }

  answer(ok: boolean): void {
    const s = this.state();
    this.state.set(null);
    s?.resolve(ok);
  }
}
