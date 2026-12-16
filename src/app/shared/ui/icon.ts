import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export const ICON_PATHS: Record<string, string> = {
  dashboard: 'M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z',
  orders: 'M9 2h6v4H9zM9 4H6a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-3M9 12h6M9 16h4',
  customers: 'M16 11a4 4 0 1 0-8 0 4 4 0 0 0 8 0zM4 21c0-4 3.6-6 8-6s8 2 8 6',
  stock: 'M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8',
  catalog: 'M4 3h12a2 2 0 0 1 2 2v16H6a2 2 0 0 1-2-2zM8 7h6M8 11h6',
  contacts: 'M4 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4zM8 10a2 2 0 1 0 4 0 2 2 0 0 0-4 0zM6 16c0-2 2-3 4-3s4 1 4 3',
  voucher: 'M6 2h12v20l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  accounting: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
  bom: 'M4 6h16M4 12h16M4 18h10M18 16l2 2 3-4',
  purchase: 'M3 4h2l2.4 11h11l2-8H6M9 20a1 1 0 1 0 0 .01M17 20a1 1 0 1 0 0 .01',
  production: 'M2 20h20V10l-6 4V10l-6 4V6H6v6L2 10zM6 20v-4M12 20v-4',
  quality: 'M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6zM8.5 12l2.5 2.5L16 9.5',
  delivery: 'M2 6h12v10H2zM14 9h4l4 4v3h-8M6 19a1.5 1.5 0 1 0 0 .01M18 19a1.5 1.5 0 1 0 0 .01',
  ai: 'M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z',
  menu: 'M3 6h18M3 12h18M3 18h18',
  close: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3',
  print: 'M6 9V3h12v6M6 18H4a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2M7 14h10v7H7z',
  check: 'M5 13l4 4L19 7',
  site: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.8c2.2.6 3.5 2.3 3.5 5.2',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.6-6 8-6s8 2 8 6',
  shield: 'M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z',
  key: 'M15 8.5a4.5 4.5 0 1 1-1.3 3.2L4 21v-3l2-.5V15h2.5l3.7-3.7A4.5 4.5 0 0 1 15 8.5zM17 8h.01',
  lock: 'M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11M12 15v2',
  logout: 'M9 3H5a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h4M16 8l4 4-4 4M20 12H9',
  history: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2',
  download: 'M12 3v12M7 11l5 5 5-5M4 20h16',
  receipt: 'M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21zM8.5 8h7M8.5 12h7M8.5 16h4',
  file: 'M6 2h8l5 5v15H6zM14 2v5h5M9 13h6M9 17h6',
  'chevron-down': 'M6 9l6 6 6-6',
  phone: 'M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM11 18h2',
  monitor: 'M3 4h18v12H3zM8 20h8M12 16v4',
  tablet: 'M5 2h14a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM11 18h2',
  pulse: 'M3 12h4l3-7 4 14 3-7h4',
  cube: 'M12 2.5l8.5 4.7v9.6L12 21.5l-8.5-4.7V7.2zM3.8 7.4L12 12l8.2-4.6M12 12v9.2',
  ruler: 'M3 17L17 3l4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  back: 'M15 5l-7 7 7 7',
  // part 18: notifications + messaging
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0',
  message: 'M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-5.4A8 8 0 1 1 21 12z',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-5M12 8h.01',
  warn: 'M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
  alert: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM15 9l-6 6M9 9l6 6',
  refresh: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5',
  play: 'M6 4l14 8-14 8z',
  external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z',
  wrench: 'M14.7 6.3a4 4 0 0 0 5 5L21 17l-4 4-5.7-1.3L4 12.4 3 9l3.4 1 4.5-4.5a4 4 0 0 1 3.8.8zM5 19l3-3',
  qr: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM20 14v3M14 20h3M20 20h1M17 17v3',
  // part 16: the delivery calendar and the team members
  'chevron-up': 'M6 15l6-6 6 6',
  calendar: 'M4 6h16v15H4zM4 10h16M8 3v5M16 3v5M8 14h2M14 14h2M8 17h2',
  team: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14a5.5 5.5 0 0 1 3.5 6',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  // part 15 (attachments)
  camera: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  image: 'M3 3h18v18H3zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5L5 21',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  pen: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  paperclip: 'M21.4 11.1l-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5',
  'chevron-left': 'M15 18l-6-6 6-6',
  'chevron-right': 'M9 18l6-6-6-6',
  // part 17 (technician app)
  'map-pin': 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  'cloud-off': 'M3 3l18 18M8 8a5 5 0 0 0-1 0 4 4 0 0 0 0 8h10M13.5 6.3A6 6 0 0 1 20 12a3.5 3.5 0 0 1-.6 5.9',
  // part 28 (product media: the cover star, the drag handle)
  star: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z',
  // show / hide a password
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  'eye-off': 'M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2',
  grip: 'M8 5.5a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0M8 12a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0M8 18.5a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0'
    + 'M13.6 5.5a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0M13.6 12a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0M13.6 18.5a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0',
};

@Component({
  selector: 'app-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" [style.width.px]="size()" [style.height.px]="size()" aria-hidden="true"><path [attr.d]="d()" /></svg>`,
  styles: `:host { display: inline-grid; place-items: center; flex: none; }`,
})
export class Icon {
  readonly name = input.required<string>();
  readonly size = input(20);
  protected readonly d = computed(() => ICON_PATHS[this.name()] ?? '');
}
