import { DOCUMENT } from '@angular/common';
import { Injectable, effect, inject, signal } from '@angular/core';

const store = {
  get: (k: string): string | null => { try { return typeof window === 'undefined' ? null : localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string): void => { try { if (typeof window !== 'undefined') localStorage.setItem(k, v); } catch { /* storage blocked (sandboxed preview) */ } },
};

@Injectable({ providedIn: 'root' })
export class Theme {
  readonly mode = signal<'light' | 'dark'>((store.get('rawaq:theme') as 'light' | 'dark') || 'light');
  private readonly doc = inject(DOCUMENT);
  constructor() {
    effect(() => {
      this.doc.documentElement.setAttribute('data-theme', this.mode());
      store.set('rawaq:theme', this.mode());
    });
  }
  toggle(): void { this.mode.update((m) => (m === 'light' ? 'dark' : 'light')); }
}
