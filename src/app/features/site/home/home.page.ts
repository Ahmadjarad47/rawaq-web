import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { Seo } from '../../../core/seo/seo.service';
import { SITE_URL } from '../../../core/seo/site-url';
import { faqPage, organization, website } from '../seo/site-schema';
import { DOOR_FAMILIES } from '../../../domain/catalog/product';
import { CountUp, Reveal, RevealGroup } from '../../../shared/motion';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { contactInfo, siteProjects, siteSectors, sitePhoto } from '../site.data';
import { Media } from '../ui/media';
import { PROJECT_RATIO, projectMediaKey } from '../site.media';
import { SiteIcon } from '../ui/site-icon';
import { Testimonials } from '../ui/testimonials';

/** The public landing page: eight calm sections, no 3D. Every image goes through <app-media>. */
@Component({
  selector: 'app-home-page',
  imports: [RouterLink, TPipe, SiteIcon, Media, CountUp, Reveal, RevealGroup, Testimonials],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'home-page' },
  templateUrl: './home.page.html',
  styleUrl: './home.page.scss',
})
export default class HomePage {
  /** the hero is a photo from the dashboard, not the built-in picture */
  protected readonly ownHero = computed(() => !!sitePhoto('home-hero'));
  protected readonly i18n = inject(I18n);
  private readonly seo = inject(Seo);
  private readonly site = inject(SITE_URL);
  protected readonly families = DOOR_FAMILIES;
  protected readonly sectors = computed(siteSectors);
  protected readonly cover = projectMediaKey;
  protected readonly coverRatio = PROJECT_RATIO;
  protected readonly projects = computed(() => siteProjects().slice(0, 3));
  protected readonly whatsapp = computed(() => `https://wa.me/${contactInfo().whatsapp}`);
  protected readonly facts = ['hinges', 'thickness', 'core', 'lock'] as const;
  protected readonly heroFacts = ['home.hero.f1', 'home.hero.f2', 'home.hero.f3'] as const;
  protected readonly steps = [1, 2, 3] as const;
  protected readonly faqs = [1, 2, 3, 4, 5] as const;
  /** figures come from the real project data, not invented claims */
  protected readonly stats = computed(() => {
    const projects = siteProjects();
    return [
      { key: 'site.stat.projects', n: projects.length },
      { key: 'site.stat.doors', n: projects.reduce((s, p) => s + p.doors, 0) },
      { key: 'site.stat.families', n: DOOR_FAMILIES.length },
      { key: 'site.stat.sectors', n: siteSectors().length },
    ].filter((x) => x.n > 0); // no projects published yet: say nothing instead of "0 projects"
  });

  constructor() {
    effect(() => {
      const t = (k: string) => this.i18n.t(k);
      this.seo.set({
        title: t('seo.home.title'), description: t('seo.home.desc'), path: '',
        jsonLd: [organization(this.site), website(this.site), faqPage(this.faqs.map((n) => ({ q: t('home.faq.q' + n), a: t('home.faq.a' + n) })))],
      });
    });
  }
}
