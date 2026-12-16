import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { ApiClient } from '../../../data/http/api-client';
import { FilesApi } from '../../../data/http/files.api';
import { TechApi } from '../../../data/http/tech.api';
import { MemoryKv } from '../../../domain/tech/outbox';
import { TechCache } from './tech-cache';
import { TechData } from './tech-data';
import { TechSync } from './tech-sync';

/** a cache over one shared Map (techStore() makes a fresh Map per call outside the browser) */
class MapCache extends TechCache {
  private readonly m = new MemoryKv();
  override async read<T>(key: string) { return this.m.get<{ at: string; value: T }>(key); }
  override async write<T>(key: string, value: T, at = 'now') { await this.m.set(key, { at, value }); }
  override async remove(key: string) { await this.m.delete(key); }
  override async clear() { await this.m.clear(); }
}

describe('TechData.bindTo (the phone data belongs to the signed-in user)', () => {
  let data: TechData;
  let cache: MapCache;
  let sync: TechSync;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: TechApi, useValue: {} }, { provide: ApiClient, useValue: {} }, { provide: FilesApi, useValue: {} }, { provide: TechCache, useClass: MapCache }],
    });
    data = TestBed.inject(TechData);
    cache = TestBed.inject(TechCache) as MapCache;
    sync = TestBed.inject(TechSync);
  });

  const queueOne = () => sync.outbox.add({ id: 'k1', kind: 'job-note', target: 'job:a', payload: { jobId: 'a', text: 'x' } });

  it('drops the cache and the queue of another technician before the new one sees or replays them', async () => {
    await cache.write('owner', 'u-a');
    await cache.write('agenda', { today: [] });
    await queueOne();
    await data.bindTo('u-b');
    expect(await cache.read('agenda')).toBeUndefined();
    expect(await sync.outbox.list()).toEqual([]);
    expect((await cache.read<string>('owner'))?.value).toBe('u-b');
  });

  it('keeps the same technician\'s unsent work', async () => {
    await cache.write('owner', 'u-a');
    await queueOne();
    await data.bindTo('u-a');
    expect((await sync.outbox.list()).map((e) => e.id)).toEqual(['k1']);
  });

  it('data stored before the owner key existed is kept only for the user of its cached identity', async () => {
    await cache.write('me', { id: 'u-a' });
    await queueOne();
    await data.bindTo('u-a');
    expect((await sync.outbox.list()).length).toBe(1);
    await cache.remove('owner');
    await data.bindTo('u-b');
    expect(await sync.outbox.list()).toEqual([]);
  });

  it('offline (no signed-in id) changes nothing', async () => {
    await cache.write('owner', 'u-a');
    await queueOne();
    await data.bindTo(undefined);
    expect((await sync.outbox.list()).length).toBe(1);
  });
});
