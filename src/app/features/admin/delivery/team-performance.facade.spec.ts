import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../core/auth/auth.service';
import { TeamPerformanceApi } from '../../../data/http/team-performance.api';
import { TeamPerformanceReport } from '../../../domain/delivery/team-performance';
import { TeamPerformanceFacade } from './team-performance.facade';

const total = { jobsDone: 0, onTime: 0, onTimePct: null, planned: 0, rescheduled: 0, failed: 0, failEvents: 0, perWorkDay: null, tickets: null, rating: null, commission: null };
const report = (from: string, to: string): TeamPerformanceReport => ({ from, to, workDays: 3, commissionVisible: false, teams: [], totals: { all: total, delivery: total, installation: total } });

/** the facade needs the API (http mode), so the test forces the `http` data mode through the real tokens: skipped when the build is the mock one */
describe('TeamPerformanceFacade', () => {
  const setup = () => {
    const api = { report: vi.fn(async (o: { from: string; to: string }) => report(o.from, o.to)) };
    TestBed.configureTestingModule({ providers: [{ provide: TeamPerformanceApi, useValue: api }, { provide: AuthService, useValue: { can: () => true } }] });
    return { api, facade: TestBed.inject(TeamPerformanceFacade) };
  };

  it('starts on this month and reads nothing until a screen asks', () => {
    const { api, facade } = setup();
    expect(facade.preset()).toBe('thisMonth');
    expect(facade.from() <= facade.to()).toBe(true);
    expect(api.report).not.toHaveBeenCalled();
  });

  it('a custom period that is backwards or over 366 days is not sent', async () => {
    const { api, facade } = setup();
    if (!facade.available()) return; // mock build: no API, nothing to read
    await facade.ensure();
    api.report.mockClear();
    facade.setRange('2026-02-01', '2026-01-01');
    expect(facade.rangeValid()).toBe(false);
    facade.setRange('2025-01-01', '2026-06-01');
    expect(facade.rangeValid()).toBe(false);
    expect(api.report).not.toHaveBeenCalled();
    facade.setRange('2026-01-01', '2026-01-31');
    expect(api.report).toHaveBeenCalledWith({ from: '2026-01-01', to: '2026-01-31', kind: '' });
  });

  it('a live change re-reads only once the tab was opened, and a kind change re-reads', async () => {
    const { api, facade } = setup();
    if (!facade.available()) return;
    await facade.refreshIfOpen();
    expect(api.report).not.toHaveBeenCalled();
    await facade.ensure();
    expect(api.report).toHaveBeenCalledTimes(1);
    await facade.refreshIfOpen();
    expect(api.report).toHaveBeenCalledTimes(2);
    facade.setKind('installation');
    expect(api.report).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'installation' }));
    expect(facade.report()).not.toBeNull();
  });
});
