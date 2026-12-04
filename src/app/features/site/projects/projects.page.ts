import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { Reveal, RevealGroup } from '../../../shared/motion';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { PROJECTS, SECTORS, SectorId } from '../site.data';
import { Media } from '../ui/media';
import { SiteIcon } from '../ui/site-icon';

@Component({
  selector: 'app-projects-page',
  imports: [RouterLink, TPipe, Media, SiteIcon, Reveal, RevealGroup],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './projects.page.html',
  styleUrl: './projects.page.scss',
})
export default class ProjectsPage {
  protected readonly i18n = inject(I18n);
  /** bound from ?sector= */
  readonly sector = input<string>();
  protected readonly sel = signal<'all' | SectorId>('all');
  protected readonly sectors = SECTORS;
  protected readonly list = computed(() => PROJECTS.filter((p) => this.sel() === 'all' || p.sector === this.sel()));
  protected readonly totalDoors = computed(() => this.list().reduce((s, p) => s + p.doors, 0));
  protected icon(id: SectorId): string { return SECTORS.find((s) => s.id === id)?.icon ?? 'door'; }
  constructor() {
    effect(() => {
      const s = this.sector();
      if (s && SECTORS.some((x) => x.id === s)) this.sel.set(s as SectorId);
    });
  }
}
