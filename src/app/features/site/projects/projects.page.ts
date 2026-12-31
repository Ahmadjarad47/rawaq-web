import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { Seo } from '../../../core/seo/seo.service';
import { SITE_URL } from '../../../core/seo/site-url';
import { breadcrumbs } from '../seo/site-schema';
import { Reveal, RevealGroup } from '../../../shared/motion';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { SectorId, SiteProject, siteProjects, siteSectors } from '../site.data';
import { Media } from '../ui/media';
import { PROJECT_RATIO, projectMediaKey } from '../site.media';
import { SiteIcon } from '../ui/site-icon';
import { ProjectAlbum } from './project-album';
import { Testimonials } from '../ui/testimonials';

@Component({
  selector: 'app-projects-page',
  imports: [RouterLink, TPipe, Media, ProjectAlbum, SiteIcon, Reveal, RevealGroup, Testimonials],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './projects.page.html',
  styleUrl: './projects.page.scss',
})
export default class ProjectsPage {
  protected readonly i18n = inject(I18n);
  private readonly seo = inject(Seo);
  private readonly site = inject(SITE_URL);
  /** bound from ?sector= */
  readonly sector = input<string>();
  protected readonly sel = signal<'all' | SectorId>('all');
  protected readonly sectors = computed(siteSectors);
  protected readonly list = computed(() => siteProjects().filter((p) => this.sel() === 'all' || p.sector === this.sel()));
  protected readonly totalDoors = computed(() => this.list().reduce((s, p) => s + p.doors, 0));
  /** the project whose album is open */
  protected readonly album = signal<SiteProject | null>(null);
  protected readonly cover = projectMediaKey;
  protected readonly coverRatio = PROJECT_RATIO;
  protected icon(id: SectorId): string { return this.sectors().find((s) => s.id === id)?.icon ?? 'door'; }
  constructor() {
    effect(() => {
      const t = (k: string) => this.i18n.t(k);
      this.seo.set({
        title: t('seo.proj.title'), description: t('seo.proj.desc'), path: '/projects',
        jsonLd: [breadcrumbs(this.site, [{ name: t('site.nav.home'), path: '' }, { name: t('site.nav.projects'), path: 'projects' }])],
      });
    });
    effect(() => {
      const s = this.sector();
      if (s && this.sectors().some((x) => x.id === s)) this.sel.set(s as SectorId);
    });
  }
}
