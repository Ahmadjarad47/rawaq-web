import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { BACKUP_STATUS_TOKEN, formatBytes } from '../../domain/ops/backups';
import { OpsApi } from './ops.api';
import { backupsFromDto } from './ops.mapper';
import { nextRequest } from './testing';

const body = {
  lastBackup: { at: '2026-12-11T00:03:12Z', ok: true, sizeBytes: 4096, file: 'rawaq-20261211-0300.dump' },
  lastOffsite: null,
  lastRestoreTest: { at: '2026-12-05T01:40:00Z', ok: true, sizeBytes: 4096, file: 'rawaq-20261205-0300.dump' },
  status: 'ok',
  runs: [],
};

describe('OpsApi', () => {
  let ctrl: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    ctrl = TestBed.inject(HttpTestingController);
  });

  it('reads /ops/backups with the take and maps the three last results and the status', async () => {
    const p = TestBed.inject(OpsApi).backups(5);
    const req = await nextRequest(ctrl, (r) => r.url === '/api/v1/ops/backups');
    expect(req.request.params.get('take')).toBe('5');
    req.flush(body);
    const o = await p;
    expect(o.status).toBe('ok');
    expect(o.lastBackup).toEqual({ at: '2026-12-11T00:03:12Z', ok: true, sizeBytes: 4096, file: 'rawaq-20261211-0300.dump' });
    expect(o.lastOffsite).toBeNull();
    expect(o.lastRestoreTest?.ok).toBe(true);
    ctrl.verify();
  });
});

describe('backups mapper and domain', () => {
  it('an unknown status is shown as failing, never as ok', () => {
    expect(backupsFromDto({ ...body, status: 'weird' }).status).toBe('failing');
    expect(backupsFromDto({ ...body, status: 'stale' }).status).toBe('stale');
  });

  it('each status has its own traffic light colour', () => {
    expect(BACKUP_STATUS_TOKEN).toEqual({ ok: 'var(--ok)', stale: 'var(--warn)', failing: 'var(--bad)' });
  });

  it('formats sizes with Latin digits', () => {
    expect(formatBytes(null)).toBe('');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(5 * 1024 * 1024 * 1024)).toBe('5.0 GB');
  });
});
