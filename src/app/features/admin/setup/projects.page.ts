import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { Alert, Confirm, Empty, MATERIAL_UI, Modal, PageHead, Pill, TPipe, tableSource } from '../../../shared/ui';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { newId } from '../../../domain/shared/dates';
import { DATA_MODE } from '../../../data/data.config';
import { SiteProject } from '../../../domain/site/site-content';
import { ofKind } from '../../../domain/lookups/lookup';
import { LookupsFacade, SiteProjectsFacade } from './setup.facade';
import { MESSAGES } from './setup.i18n';
import { setupErrorText } from './setup.errors';
import { ProjectAlbumEditor } from './project-album-editor';

/** CRUD for the delivered projects shown on the public "Our work" page. */
@Component({
  selector: 'app-projects-setup-page',
  imports: [PageHead, TPipe, Pill, Empty, Modal, Alert, ProjectAlbumEditor, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './setup.scss',
  template: `
    <div class="stack">
      <app-page-head [title]="'setup.nav.projects' | t" [sub]="'setup.projects.sub' | t">
        <button matButton="filled" type="button" (click)="open()"><mat-icon svgIcon="plus" />{{ 'setup.projects.new' | t }}</button>
      </app-page-head>
      @if (!facade.loaded()) {
        <div class="page"><p class="muted" role="status">{{ 'setup.loading' | t }}</p></div>
      } @else if (!facade.items().length) {
        <div class="page"><app-empty icon="site" [title]="'setup.empty' | t" [text]="''"><button matButton="filled" type="button" (click)="open()">{{ 'setup.projects.new' | t }}</button></app-empty></div>
      } @else {
        <div class="page flush"><div class="tbl"><table mat-table [dataSource]="ds" matSort>
          <ng-container matColumnDef="name">
            <th mat-header-cell *matHeaderCellDef mat-sort-header>{{ 'common.name' | t }}</th>
            <td mat-cell *matCellDef="let p"><b>{{ i18n.pick(p.ar, p.en) }}</b></td>
          </ng-container>
          <ng-container matColumnDef="sector">
            <th mat-header-cell *matHeaderCellDef mat-sort-header>{{ 'setup.projects.sector' | t }}</th>
            <td mat-cell *matCellDef="let p">{{ 'site.sector.' + p.sector | t }}</td>
          </ng-container>
          <ng-container matColumnDef="city">
            <th mat-header-cell *matHeaderCellDef mat-sort-header>{{ 'common.city' | t }}</th>
            <td mat-cell *matCellDef="let p">{{ i18n.pick(p.cityAr, p.cityEn) }}</td>
          </ng-container>
          <ng-container matColumnDef="doors">
            <th mat-header-cell *matHeaderCellDef mat-sort-header class="num">{{ 'setup.projects.doors' | t }}</th>
            <td mat-cell *matCellDef="let p" class="num">{{ p.doors }}</td>
          </ng-container>
          <ng-container matColumnDef="year">
            <th mat-header-cell *matHeaderCellDef mat-sort-header>{{ 'setup.projects.year' | t }}</th>
            <td mat-cell *matCellDef="let p">{{ p.year }}</td>
          </ng-container>
          <ng-container matColumnDef="photos">
            <th mat-header-cell *matHeaderCellDef class="num">{{ 'setup.projects.photos' | t }}</th>
            <td mat-cell *matCellDef="let p" class="num">{{ p.photos?.length ?? '' }}</td>
          </ng-container>
          <ng-container matColumnDef="status">
            <th mat-header-cell *matHeaderCellDef>{{ 'common.status' | t }}</th>
            <td mat-cell *matCellDef="let p">
              @if (p.active !== false && p.photos?.length === 0) { <app-pill kind="warn">{{ 'setup.projects.noPhotos' | t }}</app-pill> }
              @else { <app-pill [kind]="p.active === false ? 'neutral' : 'ok'">{{ (p.active === false ? 'common.inactive' : 'common.active') | t }}</app-pill> }
            </td>
          </ng-container>
          <ng-container matColumnDef="act">
            <th mat-header-cell *matHeaderCellDef></th>
            <td mat-cell *matCellDef="let p">
              <span class="row">
                <button matButton="text" type="button" (click)="open(p)">{{ 'common.edit' | t }}</button>
                <button matButton="outlined" class="danger" type="button" (click)="remove(p)">{{ 'common.delete' | t }}</button>
              </span>
            </td>
          </ng-container>
          <tr mat-header-row *matHeaderRowDef="cols"></tr>
          <tr mat-row *matRowDef="let p; columns: cols" [class.off]="p.active === false"></tr>
        </table></div>
        <mat-paginator [pageSize]="10" [pageSizeOptions]="[10, 25, 50]" showFirstLastButtons /></div>
      }
    </div>

    @if (draft(); as d) {
      <app-modal [heading]="(isNew() ? 'setup.projects.new' : 'setup.projects.edit') | t" (closed)="draft.set(null)">
        <form class="stack" id="project-form" (submit)="$event.preventDefault(); save()">
          <div class="grid2">
            <mat-form-field><mat-label>{{ 'setup.projects.nameAr' | t }}</mat-label><input matInput type="text" [value]="d.ar" (input)="patch({ ar: val($event) })" /></mat-form-field>
            <mat-form-field><mat-label>{{ 'setup.projects.nameEn' | t }}</mat-label><input matInput type="text" dir="ltr" [value]="d.en" (input)="patch({ en: val($event) })" /></mat-form-field>
            <mat-form-field><mat-label>{{ 'setup.projects.cityAr' | t }}</mat-label><input matInput type="text" [value]="d.cityAr" (input)="patch({ cityAr: val($event) })" /></mat-form-field>
            <mat-form-field><mat-label>{{ 'setup.projects.cityEn' | t }}</mat-label><input matInput type="text" dir="ltr" [value]="d.cityEn" (input)="patch({ cityEn: val($event) })" /></mat-form-field>
            <mat-form-field><mat-label>{{ 'setup.projects.sector' | t }}</mat-label>
              <mat-select [value]="d.sector" (selectionChange)="patch({ sector: $event.value })">@for (s of sectors(); track s.code) { <mat-option [value]="s.code">{{ i18n.pick(s.ar, s.en) }}</mat-option> }</mat-select></mat-form-field>
            <mat-form-field><mat-label>{{ 'setup.projects.family' | t }}</mat-label>
              <mat-select [value]="d.family" (selectionChange)="patch({ family: $event.value })">@for (f of families(); track f.code) { <mat-option [value]="f.code">{{ i18n.pick(f.ar, f.en) }}</mat-option> }</mat-select></mat-form-field>
            <mat-form-field><mat-label>{{ 'setup.projects.color' | t }}</mat-label>
              <mat-select [value]="d.color" (selectionChange)="patch({ color: $event.value })">@for (c of colors(); track c.code) { <mat-option [value]="c.code">{{ i18n.pick(c.ar, c.en) }}</mat-option> }</mat-select></mat-form-field>
            <mat-form-field><mat-label>{{ 'setup.projects.doors' | t }}</mat-label><input matInput type="number" min="1" dir="ltr" [value]="d.doors" (input)="patch({ doors: +val($event) })" /></mat-form-field>
            <mat-form-field><mat-label>{{ 'setup.projects.year' | t }}</mat-label><input matInput type="number" min="2000" dir="ltr" [value]="d.year" (input)="patch({ year: +val($event) })" /></mat-form-field>
            <mat-slide-toggle class="span2" [checked]="d.active !== false" (change)="patch({ active: $event.checked })">{{ 'setup.projects.visible' | t }}</mat-slide-toggle>
          </div>
          @if (error()) { <app-alert kind="bad">{{ 'setup.projects.err' | t }}</app-alert> }
        </form>
        @if (http) {
          @if (isNew()) { <p class="muted">{{ 'setup.projects.saveFirst' | t }}</p> } @else { <app-project-album-editor [projectId]="d.id" /> }
        }
        <ng-container foot>
          <button matButton="outlined" type="button" (click)="draft.set(null)">{{ 'common.cancel' | t }}</button>
          <button matButton="filled" type="submit" form="project-form">{{ 'common.save' | t }}</button>
        </ng-container>
      </app-modal>
    }`,
})
export default class ProjectsSetupPage {
  protected readonly i18n = inject(I18n);
  protected readonly facade = inject(SiteProjectsFacade);
  private readonly lookups = inject(LookupsFacade);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  protected readonly sectors = computed(() => ofKind(this.lookups.items(), 'sector'));
  protected readonly families = computed(() => ofKind(this.lookups.items(), 'doorFamily'));
  protected readonly colors = computed(() => ofKind(this.lookups.items(), 'doorColor'));
  protected readonly http = DATA_MODE === 'http';
  protected readonly cols = ['name', 'sector', 'city', 'doors', 'year', ...(this.http ? ['photos'] : []), 'status', 'act'];
  protected readonly sort = viewChild(MatSort);
  protected readonly pager = viewChild(MatPaginator);
  protected readonly ds = tableSource(this.facade.items, { sort: this.sort, paginator: this.pager, accessors: {
    name: (p) => this.i18n.pick(p.ar, p.en), sector: (p) => this.i18n.t('site.sector.' + p.sector), city: (p) => this.i18n.pick(p.cityAr, p.cityEn),
  } });
  protected readonly draft = signal<SiteProject | null>(null);
  protected readonly isNew = signal(false);
  protected readonly error = signal(false);

  constructor() {
    inject(I18n).add(MESSAGES);
    void this.facade.loadAdmin().catch((e) => this.toast.show(setupErrorText(e, this.i18n)));
    this.lookups.load();
  }
  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected checked(e: Event): boolean { return (e.target as HTMLInputElement).checked; }
  protected patch(p: Partial<SiteProject>): void { this.draft.update((d) => (d ? { ...d, ...p } : d)); }

  protected open(p?: SiteProject): void {
    this.error.set(false); this.isNew.set(!p);
    this.draft.set(p ? { ...p } : {
      id: newId('j'), sector: this.sectors()[0]?.code ?? '', ar: '', en: '', cityAr: '', cityEn: '', doors: 1,
      year: new Date().getFullYear(), family: this.families()[0]?.code ?? 'plain', color: this.colors()[0]?.code ?? 'white', active: true,
    });
  }
  protected async save(): Promise<void> {
    const d = this.draft();
    if (!d) return;
    const ok = d.ar.trim() && d.cityAr.trim() && d.doors > 0 && d.year > 1900;
    this.error.set(!ok);
    if (!ok) return;
    let saved: SiteProject;
    try {
      saved = await this.facade.saveProject({ ...d, ar: d.ar.trim(), en: d.en.trim() || d.ar.trim(), cityAr: d.cityAr.trim(), cityEn: d.cityEn.trim() || d.cityAr.trim() }, this.isNew());
    } catch (e) { this.toast.show(setupErrorText(e, this.i18n), 5000); return; }
    // a new project stays open: its album needs the saved project
    if (this.http && this.isNew()) {
      this.draft.set({ ...saved }); this.isNew.set(false);
      this.toast.show(this.i18n.t('setup.projects.nowPhotos'));
      return;
    }
    this.toast.show(this.i18n.t(this.isNew() ? 'setup.created' : 'setup.updated'));
    this.draft.set(null);
  }
  protected async remove(p: SiteProject): Promise<void> {
    if (!(await this.confirm.ask(this.i18n.t('setup.deleteConfirm', { name: this.i18n.pick(p.ar, p.en) })))) return;
    try { await this.facade.removeProject(p); } catch (e) { this.toast.show(setupErrorText(e, this.i18n), 5000); return; }
    this.toast.show(this.i18n.t('setup.deleted'));
  }
}
