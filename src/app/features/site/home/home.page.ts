import { ChangeDetectionStrategy, Component, inject, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { DOOR_FAMILIES, DoorFamily } from '../../../domain/catalog/product';
import { CountUp } from '../../../shared/motion';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { CONTACT, PROJECTS, SECTORS } from '../site.data';
import { SECTOR_LOOKS } from '../../../shared/three/home-looks';
import { SiteIcon } from '../ui/site-icon';
import { HomeWorld } from './home-world';

@Component({
  selector: 'app-home-page',
  imports: [RouterLink, TPipe, SiteIcon, HomeWorld, CountUp],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.page.html',
  styleUrl: './home.page.scss',
})
export default class HomePage {
  protected readonly i18n = inject(I18n);
  protected readonly world = viewChild(HomeWorld);

  protected readonly families = DOOR_FAMILIES;
  protected readonly sectors = SECTORS;
  protected readonly sectorLooks = SECTOR_LOOKS;
  protected readonly projects = PROJECTS.slice(0, 4);
  protected readonly whatsapp = `https://wa.me/${CONTACT.whatsapp}`;
  protected readonly facts = ['hinges', 'thickness', 'core', 'lock'] as const;
  protected readonly moods = [
    { key: 'home.feel.m1', family: 'concealed', color: 'beige' }, { key: 'home.feel.m2', family: 'glass', color: 'white' }, { key: 'home.feel.m3', family: 'luxury', color: 'walnut' },
  ] as const;
  protected readonly faq = [1, 2, 3, 4, 5];
  protected readonly proof = [
    { n: 100, suffix: '%', key: 'home.climate.p1' },
    { n: 0, suffix: '', key: 'home.climate.p2' },
    { n: DOOR_FAMILIES.length, suffix: '', key: 'home.climate.p3' },
  ];
  /** figures come from the real project data, not invented claims */
  protected readonly stats = [
    { key: 'site.stat.projects', n: PROJECTS.length },
    { key: 'site.stat.doors', n: PROJECTS.reduce((s, p) => s + p.doors, 0) },
    { key: 'site.stat.families', n: DOOR_FAMILIES.length },
    { key: 'site.stat.sectors', n: SECTORS.length },
  ];

  /** hover / focus preview on the 3D door (sliding has no room in this scene, so it does not preview) */
  protected preview(family: DoorFamily | null, color?: string): void {
    this.world()?.preview(family === 'sliding' ? null : family, color);
  }
}
