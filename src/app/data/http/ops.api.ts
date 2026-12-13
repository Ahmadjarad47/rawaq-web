import { Injectable, inject } from '@angular/core';
import { BackupsOverview } from '../../domain/ops/backups';
import { ApiClient } from './api-client';
import { BackupsDto, backupsFromDto } from './ops.mapper';

/** Backups and monitoring (docs/modules/26-backups-monitoring.md): a read-only status, needs `setup.view`. Never cached: it is what you check after a backup. */
@Injectable({ providedIn: 'root' })
export class OpsApi {
  private readonly api = inject(ApiClient);

  async backups(take = 20): Promise<BackupsOverview> { return backupsFromDto(await this.api.get<BackupsDto>('/ops/backups', { take })); }
}
