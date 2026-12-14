import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';

const P: Record<string, string> = {
  villa: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6',
  hotel: 'M5 21V4h14v17M9 8h2M13 8h2M9 12h2M13 12h2M10 21v-4h4v4',
  clinic: 'M4 21V8h16v13M12 11v6M9 14h6M8 8V4h8v4',
  office: 'M6 21V3h12v18M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2M3 21h18',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5',
  water: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z',
  termite: 'M12 8v8M8 10l-3-2M16 10l3-2M8 14l-3 2M16 14l3 2M9 6l1.5 2M15 6l-1.5 2M3 3l18 18',
  factory: 'M3 21V10l6 3V10l6 3V6h4v15zM7 17h2M12 17h2',
  truck: 'M2 6h12v10H2zM14 9h4l4 4v3h-8M6 19a1.5 1.5 0 1 0 0 .01M18 19a1.5 1.5 0 1 0 0 .01',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
  mail: 'M3 6h18v12H3zM3 7l9 7 9-7',
  whatsapp: 'M4 20l1.3-4.2A8 8 0 1 1 8.2 18.8zM9 9c0 3 3 6 6 6l1.2-1.5-2-1-1 .6c-1-.5-1.8-1.3-2.3-2.3l.6-1-1-2z',
  pin: 'M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  check: 'M5 13l4 4L19 7',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  ruler: 'M3 17L17 3l4 4L7 21zM8 12l2 2M11 9l2 2M14 6l2 2',
  palette: 'M12 3a9 9 0 0 0 0 18c1.5 0 2-1 1.5-2.2-.5-1.3.2-2.3 1.6-2.3H17a4 4 0 0 0 4-4c0-5-4-9.5-9-9.5zM7.5 11h.01M10 7.5h.01M14.5 7.5h.01',
  menu: 'M3 6h18M3 12h18M3 18h18',
  close: 'M6 6l12 12M18 6L6 18',
  moon: 'M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  spark: 'M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z',
  door: 'M6 3h12v18H6zM15 12h.01',
  // part 15: the photo picker of the public pages
  plus: 'M12 5v14M5 12h14',
  camera: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
};

@Component({
  selector: 'app-sicon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" [style.width.px]="size()" [style.height.px]="size()" [style.transform]="flip() && i18n.dir() === 'rtl' ? 'scaleX(-1)' : null" aria-hidden="true"><path [attr.d]="d()" /></svg>`,
  styles: `:host { display: inline-grid; place-items: center; flex: none; }`,
})
export class SiteIcon {
  protected readonly i18n = inject(I18n);
  readonly name = input.required<string>();
  readonly size = input(22);
  /** mirror in RTL (for arrows) */
  readonly flip = input(false);
  protected readonly d = computed(() => P[this.name()] ?? '');
}
