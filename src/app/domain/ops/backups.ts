/** Backup status (part 26): read-only, written by the backup container's scripts. Domain: no Angular, no HTTP. */
export type BackupStatus = 'ok' | 'stale' | 'failing';

/** the last run of one kind (backup, off-site copy, restore test); `at` is when it ended (ISO) */
export interface BackupRunSummary { at: string; ok: boolean; sizeBytes: number | null; file: string | null }

export interface BackupsOverview {
  lastBackup: BackupRunSummary | null;
  lastOffsite: BackupRunSummary | null;
  lastRestoreTest: BackupRunSummary | null;
  status: BackupStatus;
}

/** the traffic light of the card: ok green, stale yellow, failing red (CSS tokens --ok / --warn / --bad) */
export const BACKUP_STATUS_TOKEN: Record<BackupStatus, string> = { ok: 'var(--ok)', stale: 'var(--warn)', failing: 'var(--bad)' };

/** 1536 -> "1.5 KB"; Latin digits in both languages */
export function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) { value /= 1024; i++; }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[i]}`;
}
