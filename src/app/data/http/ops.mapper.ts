import { BackupRunSummary, BackupStatus, BackupsOverview } from '../../domain/ops/backups';

/** `GET /ops/backups` (spec 26 section 2.9); `runs` (the newest lines) is not shown by the card */
export interface BackupRunSummaryDto { at: string; ok: boolean; sizeBytes: number | null; file: string | null }
export interface BackupsDto {
  lastBackup: BackupRunSummaryDto | null;
  lastOffsite: BackupRunSummaryDto | null;
  lastRestoreTest: BackupRunSummaryDto | null;
  status: string;
  runs?: unknown[];
}

const summaryFromDto = (d: BackupRunSummaryDto | null | undefined): BackupRunSummary | null =>
  d ? { at: d.at, ok: d.ok, sizeBytes: d.sizeBytes ?? null, file: d.file ?? null } : null;

/** an unknown status is treated as failing: a card that says "ok" by mistake is worse than one that is loud */
const statusFromDto = (s: string): BackupStatus => (s === 'ok' || s === 'stale' || s === 'failing' ? s : 'failing');

export function backupsFromDto(d: BackupsDto): BackupsOverview {
  return {
    lastBackup: summaryFromDto(d.lastBackup), lastOffsite: summaryFromDto(d.lastOffsite), lastRestoreTest: summaryFromDto(d.lastRestoreTest),
    status: statusFromDto(d.status),
  };
}
