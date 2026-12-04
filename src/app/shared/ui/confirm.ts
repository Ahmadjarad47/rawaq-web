import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class Confirm {
  readonly pending = signal<{ message: string; resolve: (v: boolean) => void } | null>(null);
  ask(message: string): Promise<boolean> {
    return new Promise((resolve) => this.pending.set({ message, resolve }));
  }
  answer(v: boolean): void { this.pending()?.resolve(v); this.pending.set(null); }
}
