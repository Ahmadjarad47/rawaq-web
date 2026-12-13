import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { permChecker } from '../../../core/auth/can';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { ApiError } from '../../../data/http/api-client';
import { DEFAULT_TEAM_CAPACITY, Team, teamMembers } from '../../../domain/delivery/delivery';
import { Confirm, Empty, MATERIAL_UI, Pill, TPipe } from '../../../shared/ui';
import { MESSAGES } from './calendar.i18n';
import { DeliveryFacade } from './delivery.facade';
import { TeamModal } from './team.modal';

/**
 * "الفرق" (part 16): the delivery and installation teams with their members (a link icon on a member tied to a user account), the daily capacity and the state;
 * create, edit, stop / start and delete (a team with jobs cannot be deleted: Team.InUse offers to stop it). Works in mock and http builds (the facade has both).
 */
@Component({
  selector: 'app-teams-tab',
  imports: [...MATERIAL_UI, Empty, Pill, TPipe, TeamModal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .bar { display: flex; align-items: center; gap: .75rem; margin-block-end: .75rem; }
    .bar .grow { flex: 1; }
    .members { display: flex; flex-wrap: wrap; gap: .25rem; }
    .member { display: inline-flex; align-items: center; gap: .25rem; padding: .1rem .55rem; border-radius: 999px; background: var(--line-soft); font-size: .82rem; }
    .member mat-icon { inline-size: 14px; block-size: 14px; color: var(--ok); }
    .stopped td { opacity: .6; }
    .cap { font-variant-numeric: tabular-nums; }
  `,
  template: `
    <div class="bar">
      <span class="muted">{{ teams().length }} · {{ 'nav.delivery' | t }}</span>
      <span class="grow"></span>
      @if (can('delivery.create')) { <button matButton="filled" type="button" (click)="create()"><mat-icon svgIcon="plus" /> {{ 'teams.new' | t }}</button> }
    </div>
    @if (teams().length === 0) {
      <app-empty icon="team" [title]="'teams.empty' | t" [text]="'teams.emptyText' | t" />
    } @else {
      <div class="tbl">
        <table mat-table [dataSource]="teams()">
          <ng-container matColumnDef="name">
            <th mat-header-cell *matHeaderCellDef>{{ 'teams.name' | t }}</th>
            <td mat-cell *matCellDef="let t" [attr.data-label]="'teams.name' | t"><b>{{ i18n.pick(t.name, t.nameEn) }}</b></td>
          </ng-container>
          <ng-container matColumnDef="kind">
            <th mat-header-cell *matHeaderCellDef>{{ 'teams.kind' | t }}</th>
            <td mat-cell *matCellDef="let t" [attr.data-label]="'teams.kind' | t"><app-pill [kind]="t.kind === 'delivery' ? 'info' : 'warn'">{{ 'delivery.kind.' + t.kind | t }}</app-pill></td>
          </ng-container>
          <ng-container matColumnDef="members">
            <th mat-header-cell *matHeaderCellDef>{{ 'teams.members' | t }}</th>
            <td mat-cell *matCellDef="let t" [attr.data-label]="'teams.members' | t"><div class="members">
              @for (m of rows(t); track $index) {
                <span class="member" [matTooltip]="m.userId ? i18n.t('teams.linked', { name: i18n.pick(m.userName ?? m.name, m.userNameEn) }) : ''">
                  @if (m.userId) { <mat-icon svgIcon="link" /> }{{ m.name }}
                </span>
              }
            </div></td>
          </ng-container>
          <ng-container matColumnDef="capacity">
            <th mat-header-cell *matHeaderCellDef>{{ 'teams.capacity' | t }}</th>
            <td mat-cell *matCellDef="let t" class="cap num" [attr.data-label]="'teams.capacity' | t">{{ 'teams.perDay' | t: { n: t.capacity ?? defaultCapacity } }}</td>
          </ng-container>
          <ng-container matColumnDef="state">
            <th mat-header-cell *matHeaderCellDef>{{ 'cal.status' | t }}</th>
            <td mat-cell *matCellDef="let t" [attr.data-label]="'cal.status' | t">
              <app-pill [kind]="t.active === false ? 'neutral' : 'ok'">{{ (t.active === false ? 'teams.stopped' : 'common.active') | t }}</app-pill>
            </td>
          </ng-container>
          <ng-container matColumnDef="actions">
            <th mat-header-cell *matHeaderCellDef></th>
            <td mat-cell *matCellDef="let t">
              @if (can('delivery.edit') || can('delivery.delete')) {
                <button matIconButton type="button" [matMenuTriggerFor]="menu" [attr.aria-label]="i18n.pick(t.name, t.nameEn)"><mat-icon svgIcon="menu" /></button>
                <mat-menu #menu="matMenu">
                  @if (can('delivery.edit')) {
                    <button mat-menu-item type="button" (click)="edit(t)">{{ 'teams.edit' | t }}</button>
                    <button mat-menu-item type="button" (click)="toggle(t)">{{ (t.active === false ? 'teams.start' : 'teams.stop') | t }}</button>
                  }
                  @if (can('delivery.delete')) { <button mat-menu-item type="button" (click)="remove(t)">{{ 'common.delete' | t }}</button> }
                </mat-menu>
              }
            </td>
          </ng-container>
          <tr mat-header-row *matHeaderRowDef="cols"></tr>
          <tr mat-row *matRowDef="let row; columns: cols" [class.stopped]="row.active === false"></tr>
        </table>
      </div>
    }
    @if (editing(); as e) {
      <app-team-modal [team]="e" [busy]="busy()" [serverError]="error()" (saved)="save($event)" (closed)="editing.set(null)" />
    }
  `,
})
export class TeamsTab {
  protected readonly i18n = inject(I18n);
  private readonly d = inject(DeliveryFacade);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  protected readonly can = permChecker();
  protected readonly defaultCapacity = DEFAULT_TEAM_CAPACITY;
  protected readonly cols = ['name', 'kind', 'members', 'capacity', 'state', 'actions'];
  protected readonly teams = computed(() => [...this.d.teams()].sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name)));
  protected readonly editing = signal<Team | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() { this.i18n.add(MESSAGES); }

  protected rows(t: Team) { return teamMembers(t); }
  protected create(): void { this.error.set(null); this.editing.set({ id: '', name: '', kind: 'delivery', members: [''], active: true, capacity: DEFAULT_TEAM_CAPACITY }); }
  protected edit(t: Team): void { this.error.set(null); this.editing.set(t); }

  protected async save(t: Team): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const next = t.id ? t : { ...t, id: 'tm' + Math.random().toString(36).slice(2, 9) };
      await this.d.saveTeam(next);
      this.editing.set(null);
      this.toast.show(this.i18n.t('common.saved'));
    } catch (e) {
      this.error.set(this.d.errorText(e));
    } finally { this.busy.set(false); }
  }

  protected async toggle(t: Team): Promise<void> {
    try {
      await this.d.saveTeam({ ...t, active: t.active === false });
      this.toast.show(this.i18n.t('common.saved'));
    } catch (e) { this.toast.show(this.d.errorText(e)); }
  }

  protected async remove(t: Team): Promise<void> {
    if (!(await this.confirm.ask(this.i18n.t('teams.confirmDelete', { name: this.i18n.pick(t.name, t.nameEn) })))) return;
    try {
      await this.d.removeTeam(t);
      this.toast.show(this.i18n.t('common.deleted'));
    } catch (e) {
      if (ApiError.from(e).code === 'Team.InUse' && t.active !== false && this.can('delivery.edit') && (await this.confirm.ask(this.i18n.t('teams.inUse')))) await this.toggle(t);
      else this.toast.show(this.d.errorText(e));
    }
  }
}
