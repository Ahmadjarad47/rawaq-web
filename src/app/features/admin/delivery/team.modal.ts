import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { DATA_MODE } from '../../../data/data.config';
import { CalendarApi } from '../../../data/http/calendar.api';
import { DEFAULT_TEAM_CAPACITY, LinkableUser, Team, TeamKind, TeamMember, TeamRule, teamErrors, teamMembers } from '../../../domain/delivery/delivery';
import { Alert, MATERIAL_UI, Modal, TPipe } from '../../../shared/ui';
import { MESSAGES } from './calendar.i18n';

/**
 * Create / edit a team (part 16): the names, the kind (locked when the team has jobs: the server answers Team.KindLocked), the daily capacity, active, and the members in order,
 * each optionally linked to a user account (http: GET /teams/linkable-users; a linked member with no name takes the user's). Emits the team to save; the page saves it.
 */
@Component({
  selector: 'app-team-modal',
  imports: [...MATERIAL_UI, Modal, Alert, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .members { display: grid; gap: .25rem; margin-block: .25rem .75rem; }
    .member { display: grid; grid-template-columns: 1.5rem minmax(0, 1fr) minmax(0, 1fr) auto; gap: .5rem; align-items: center; }
    .member > b { color: var(--mut); text-align: center; }
    .member mat-form-field { inline-size: 100%; }
    .acts { display: flex; gap: 0; }
    .hint { font-size: .8rem; color: var(--mut); margin: -.5rem 0 .5rem; }
    h4 { margin: .5rem 0 .25rem; font-size: .95rem; }
    @media (max-width: 640px) { .member { grid-template-columns: 1.25rem minmax(0, 1fr) auto; } .member .user { grid-column: 2 / -1; } }
  `,
  template: `
    <app-modal [heading]="(isNew() ? 'teams.new' : 'teams.edit') | t" (closed)="closed.emit()">
      <form (submit)="$event.preventDefault(); save()">
        <div class="grid2">
          <mat-form-field><mat-label>{{ 'teams.name' | t }}</mat-label>
            <input matInput required maxlength="80" [value]="name()" (input)="name.set(val($event))" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'teams.nameEn' | t }}</mat-label>
            <input matInput maxlength="80" dir="ltr" [value]="nameEn()" (input)="nameEn.set(val($event))" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'teams.kind' | t }}</mat-label>
            <mat-select [value]="kind()" (selectionChange)="kind.set($event.value)">
              <mat-option value="delivery">{{ 'delivery.kind.delivery' | t }}</mat-option>
              <mat-option value="installation">{{ 'delivery.kind.installation' | t }}</mat-option>
            </mat-select></mat-form-field>
          <mat-form-field><mat-label>{{ 'teams.capacity' | t }}</mat-label>
            <input matInput type="number" min="1" max="20" step="1" dir="ltr" [value]="capacity()" (input)="capacity.set(+val($event))" />
            <mat-hint>{{ 'teams.capacityHint' | t }}</mat-hint></mat-form-field>
          <mat-slide-toggle class="span2" [checked]="active()" (change)="active.set($event.checked)">{{ 'teams.active' | t }}</mat-slide-toggle>
        </div>
        <h4>{{ 'teams.members' | t }}</h4>
        <div class="members">
          @for (m of members(); track $index; let i = $index; let first = $first; let last = $last) {
            <div class="member">
              <b>{{ i + 1 }}</b>
              <mat-form-field subscriptSizing="dynamic"><mat-label>{{ 'teams.member' | t }}</mat-label>
                <input matInput maxlength="80" [value]="m.name" (input)="setName(i, val($event))" /></mat-form-field>
              @if (linkable()) {
                <mat-form-field class="user" subscriptSizing="dynamic"><mat-label>{{ 'teams.user' | t }}</mat-label>
                  <mat-select [value]="m.userId ?? ''" (selectionChange)="setUser(i, $event.value)">
                    <mat-option value="">{{ 'teams.noUser' | t }}</mat-option>
                    @for (u of userOptions(m); track u.id) {
                      <mat-option [value]="u.id">{{ i18n.pick(u.name, u.nameEn) }} <small class="muted">· {{ i18n.pick(u.roleName, u.roleNameEn) }}</small></mat-option>
                    }
                  </mat-select></mat-form-field>
              }
              <span class="acts">
                <button matIconButton type="button" [disabled]="first" [attr.aria-label]="'teams.moveUp' | t" [matTooltip]="'teams.moveUp' | t" (click)="moveMember(i, -1)"><mat-icon svgIcon="chevron-up" /></button>
                <button matIconButton type="button" [disabled]="last" [attr.aria-label]="'teams.moveDown' | t" [matTooltip]="'teams.moveDown' | t" (click)="moveMember(i, 1)"><mat-icon svgIcon="chevron-down" /></button>
                <button matIconButton type="button" [disabled]="members().length === 1" [attr.aria-label]="'teams.removeMember' | t" [matTooltip]="'teams.removeMember' | t" (click)="removeMember(i)"><mat-icon svgIcon="trash" /></button>
              </span>
            </div>
          }
        </div>
        <button matButton="outlined" type="button" [disabled]="members().length >= 20" (click)="addMember()"><mat-icon svgIcon="plus" /> {{ 'teams.addMember' | t }}</button>
        @if (errors().length) { <app-alert kind="bad">@for (e of errors(); track e) { <span style="display:block">{{ 'teams.err.' + e | t }}</span> }</app-alert> }
        @if (serverError()) { <app-alert kind="bad">{{ serverError() }}</app-alert> }
        <button type="submit" hidden>{{ 'common.save' | t }}</button>
      </form>
      <ng-container foot>
        <span class="grow"></span>
        <button matButton="outlined" type="button" (click)="closed.emit()">{{ 'common.cancel' | t }}</button>
        <button matButton="filled" type="button" [disabled]="busy()" (click)="save()">{{ 'common.save' | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class TeamModal {
  protected readonly i18n = inject(I18n);
  private readonly api = DATA_MODE === 'http' ? inject(CalendarApi) : null;
  readonly team = input<Team | null>(null);
  readonly busy = input(false);
  readonly serverError = input<string | null>(null);
  readonly saved = output<Team>();
  readonly closed = output<void>();

  protected readonly isNew = computed(() => !this.team()?.version && !this.team()?.id);
  protected readonly name = signal('');
  protected readonly nameEn = signal('');
  protected readonly kind = signal<TeamKind>('delivery');
  protected readonly capacity = signal(DEFAULT_TEAM_CAPACITY);
  protected readonly active = signal(true);
  protected readonly members = signal<TeamMember[]>([{ name: '' }]);
  protected readonly users = signal<LinkableUser[]>([]);
  protected readonly linkable = computed(() => !!this.api);
  protected readonly errors = signal<TeamRule[]>([]);

  constructor() {
    this.i18n.add(MESSAGES);
    queueMicrotask(() => this.fill());
    void this.api?.linkableUsers().then((u) => this.users.set(u)).catch(() => this.users.set([]));
  }
  private fill(): void {
    const t = this.team();
    if (!t) return;
    this.name.set(t.name); this.nameEn.set(t.nameEn ?? ''); this.kind.set(t.kind); this.capacity.set(t.capacity ?? DEFAULT_TEAM_CAPACITY); this.active.set(t.active ?? true);
    const m = teamMembers(t);
    this.members.set(m.length ? m : [{ name: '' }]);
  }
  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  /** the users to offer on a row: the free ones plus the one already on this row (a user is linked once per team) */
  protected userOptions(row: TeamMember): LinkableUser[] {
    const taken = new Set(this.members().map((m) => m.userId).filter((u) => u && u !== row.userId));
    return this.users().filter((u) => !taken.has(u.id));
  }
  protected setName(i: number, name: string): void { this.members.update((l) => l.map((m, k) => (k === i ? { ...m, name } : m))); }
  protected setUser(i: number, id: string): void {
    const u = this.users().find((x) => x.id === id);
    this.members.update((l) => l.map((m, k) => {
      if (k !== i) return m;
      if (!u) return { name: m.name };
      return { name: m.name.trim() ? m.name : this.i18n.pick(u.name, u.nameEn), userId: u.id, userName: u.name, userNameEn: u.nameEn };
    }));
  }
  protected addMember(): void { this.members.update((l) => [...l, { name: '' }]); }
  protected removeMember(i: number): void { this.members.update((l) => l.filter((_, k) => k !== i)); }
  protected moveMember(i: number, d: number): void {
    this.members.update((l) => { const c = [...l]; const j = i + d; if (j < 0 || j >= c.length) return l; [c[i], c[j]] = [c[j], c[i]]; return c; });
  }
  protected save(): void {
    const rows = this.members().filter((m) => m.name.trim() || m.userId).map((m) => ({ ...m, name: m.name.trim() }));
    const base = this.team();
    const next: Team = {
      ...(base ?? { id: '' }), name: this.name().trim(), kind: this.kind(), capacity: this.capacity(), active: this.active(),
      members: rows.map((m) => m.name), memberDetails: rows,
    } as Team;
    const nameEn = this.nameEn().trim();
    if (nameEn) next.nameEn = nameEn; else delete next.nameEn;
    const errors = teamErrors(next, rows);
    this.errors.set(errors);
    if (!errors.length) this.saved.emit(next);
  }
}
