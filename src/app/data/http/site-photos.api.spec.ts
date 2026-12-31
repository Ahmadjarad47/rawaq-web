import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { bundleFromDto } from './masterdata.mapper';
import { SitePhotosApi } from './site-photos.api';
import { nextRequest } from './testing';

describe('SitePhotosApi', () => {
  let api: SitePhotosApi;
  let ctrl: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(SitePhotosApi);
    ctrl = TestBed.inject(HttpTestingController);
  });

  it('uploads to a place or to a project, never both', async () => {
    const file = new File(['x'], 'a.jpg', { type: 'image/jpeg' });
    const p = api.upload({ slot: 'home-hero' }, file);
    const r = await nextRequest(ctrl, (x) => x.method === 'POST' && x.url === '/api/v1/site-photos');
    const form = r.request.body as FormData;
    expect([form.get('slot'), form.get('projectId'), (form.get('file') as File).name]).toEqual(['home-hero', null, 'a.jpg']);
    r.flush({ id: '1' }, { status: 201, statusText: 'Created' });
    expect((await p).id).toBe('1');
  });

  it('orders an album with every id', async () => {
    const p = api.reorder('p1', ['b', 'a']);
    const r = await nextRequest(ctrl, (x) => x.method === 'PUT' && x.url === '/api/v1/site-projects/p1/photos/order');
    expect(r.request.body).toEqual({ ids: ['b', 'a'] });
    r.flush([]);
    await p;
  });

  it('reads a bundle of an older server without photos', () => {
    const b = bundleFromDto({ lookups: {}, settings: { sizes: {}, presets: [], contact: {}, production: { workingDays: [], hoursPerDay: 8 } }, projects: [{ id: 'x' }] } as never);
    expect(b.photos).toEqual({});
    expect(b.projects[0].photos).toBeUndefined();
  });
});
