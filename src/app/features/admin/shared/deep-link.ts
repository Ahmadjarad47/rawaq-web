import { inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { EntityStore } from '../../../data/entity-store';
import { Repository } from '../../../data/ports/repository';

/**
 * A route query parameter a page acts on once (part 14: the links of the command palette, `?open={id}`, `?new=1`, `?door={id}`).
 * The handler runs whenever the parameter appears, also when the page is already open; then the parameter is removed (replaceUrl)
 * so Back or a refresh does not run it again. Call it from a constructor (injection context).
 */
export function onQueryParam(name: string, run: (value: string) => unknown): void {
  const route = inject(ActivatedRoute);
  const router = inject(Router);
  route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((p) => {
    const value = p.get(name);
    if (!value) return;
    void router.navigate([], { relativeTo: route, queryParams: { [name]: null }, queryParamsHandling: 'merge', replaceUrl: true });
    void Promise.resolve().then(() => run(value)).catch(() => undefined);
  });
}

/** one entity by id: the store's copy, else the repository's (kept in the store so `byId` finds it); undefined when it is gone or unreadable */
export async function entityById<T extends { id: string }>(store: EntityStore<T>, repo: Repository<T>, id: string): Promise<T | undefined> {
  const known = store.byId(id);
  if (known) return known;
  try {
    const found = await repo.get(id);
    if (found) store.upsertLocal(found);
    return found;
  } catch { return undefined; }
}
