import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { EntityStore } from '../../../data/entity-store';
import { LOOKUPS, SETTINGS, SITE_PROJECTS } from '../../../data/ports/lookups.tokens';
import { I18n } from '../../../core/i18n/i18n.service';
import { AppSettings, LookupItem, LookupKind, applyLookups, applySettings, lookupLabels, ofKind } from '../../../domain/lookups/lookup';
import { SiteProject, applySiteContent } from '../../../domain/site/site-content';

/** Master data: one store for every small list (types, families, colours, accessories …). Publishes into the live domain registries. */
@Injectable({ providedIn: 'root' })
export class LookupsFacade extends EntityStore<LookupItem> {
  private readonly i18n = inject(I18n);
  /** bumps after every publish so screens that cache registry values can recompute */
  readonly version = signal(0);
  constructor() {
    super(inject(LOOKUPS));
    effect(() => {
      const items = this.items();
      if (!this.loaded()) return;
      untracked(() => this.publish(items));
    });
  }
  publish(items: LookupItem[] = this.items()): void { applyLookups(items); this.i18n.setOverrides(lookupLabels(items)); this.version.update((v) => v + 1); }
  of(kind: LookupKind): LookupItem[] { return ofKind(this.items(), kind); }
}

@Injectable({ providedIn: 'root' })
export class SettingsFacade extends EntityStore<AppSettings> {
  constructor() {
    super(inject(SETTINGS));
    effect(() => { const s = this.byId('main'); if (this.loaded()) untracked(() => applySettings(s)); });
  }
  readonly main = () => this.byId('main');
  publish(): void { applySettings(this.byId('main')); }
}

@Injectable({ providedIn: 'root' })
export class SiteProjectsFacade extends EntityStore<SiteProject> {
  constructor() {
    super(inject(SITE_PROJECTS));
    effect(() => { const l = this.items(); if (this.loaded()) untracked(() => applySiteContent({ projects: l })); });
  }
  publish(): void { applySiteContent({ projects: this.items() }); }
}

/** runs once before the first render (app initializer): the registries are filled before any screen reads them */
export const loadMasterData = async (): Promise<void> => {
  const f = [inject(LookupsFacade), inject(SettingsFacade), inject(SiteProjectsFacade)] as const; // inject() before the first await
  await Promise.all(f.map((x) => x.load()));
  f.forEach((x) => x.publish());
};
