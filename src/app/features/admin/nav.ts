import type { PermModule } from '../../domain/users/user';

export type NavGroup = 'main' | 'sales' | 'factory' | 'finance' | 'setup' | 'site' | 'admin';
export interface NavItem { path: string; key: string; icon: string; group: NavGroup; /** permission module when it differs from the path */ perm?: PermModule; /** the screen needs the API (part 18): hidden from the menu in the offline demo builds */ httpOnly?: boolean; }
const setup = (slug: string, icon: string, group: NavGroup = 'setup'): NavItem => ({ path: `setup/${slug}`, key: `setup.nav.${slug}`, icon, group, perm: 'setup' });
export const NAV: NavItem[] = [
  { path: 'dashboard', key: 'nav.dashboard', icon: 'dashboard', group: 'main' },
  { path: 'quotes', key: 'nav.quotes', icon: 'catalog', group: 'sales' },
  { path: 'surveys', key: 'nav.surveys', icon: 'ruler', group: 'sales', perm: 'quotes' },
  { path: 'orders', key: 'nav.orders', icon: 'orders', group: 'sales' },
  { path: 'projects', key: 'nav.projects', icon: 'site', group: 'sales', perm: 'orders' },
  { path: 'customers', key: 'nav.customers', icon: 'customers', group: 'sales' },
  { path: 'catalog', key: 'nav.catalog', icon: 'catalog', group: 'sales' },
  { path: 'contacts', key: 'nav.contacts', icon: 'contacts', group: 'sales' },
  { path: 'messages', key: 'nav.messages', icon: 'message', group: 'sales', perm: 'customers', httpOnly: true },
  { path: 'aftersales', key: 'nav.aftersales', icon: 'wrench', group: 'sales', httpOnly: true },
  { path: 'stock', key: 'nav.stock', icon: 'stock', group: 'factory' },
  { path: 'bom', key: 'nav.bom', icon: 'bom', group: 'factory' },
  { path: 'purchasing', key: 'nav.purchasing', icon: 'purchase', group: 'factory' },
  { path: 'vouchers', key: 'nav.vouchers', icon: 'voucher', group: 'factory' },
  { path: 'production', key: 'nav.production', icon: 'production', group: 'factory' },
  { path: 'quality', key: 'nav.quality', icon: 'quality', group: 'factory' },
  { path: 'delivery', key: 'nav.delivery', icon: 'delivery', group: 'factory' },
  { path: 'accounting', key: 'nav.accounting', icon: 'accounting', group: 'finance' },
  { path: 'assistant', key: 'nav.assistant', icon: 'ai', group: 'finance' },
  // Master data — "البيانات الأساسية"
  setup('door-types', 'catalog'), setup('door-families', 'catalog'), setup('colors', 'catalog'), setup('accessories', 'bom'),
  setup('sizes', 'catalog'), setup('stock-categories', 'stock'), setup('customer-types', 'customers'),
  setup('defect-categories', 'quality'), setup('check-items', 'quality'), setup('planning', 'production'), setup('company', 'voucher'), setup('backups', 'shield'), ...[setup('messaging', 'message'), setup('templates', 'file')].map((n) => ({ ...n, httpOnly: true })),
  ...[setup('quotes', 'catalog'), setup('lost-reasons', 'catalog')].map((n) => ({ ...n, httpOnly: true })),
  { ...setup('aftersales', 'wrench'), httpOnly: true },
  { ...setup('tracking', 'orders'), httpOnly: true },
  // Public website content — "محتوى الموقع"
  { ...setup('photos', 'site', 'site'), httpOnly: true }, setup('sectors', 'site', 'site'), setup('projects', 'site', 'site'), setup('contact', 'contacts', 'site'),
  { path: 'users', key: 'nav.users', icon: 'users', group: 'admin' },
  // part 15: attachments settings (the customer signature on a done job, the public photo limit)
  { ...setup('files', 'paperclip'), httpOnly: true },
];
/** the permission module a nav item is guarded by */
export const permOf = (n: NavItem): PermModule => n.perm ?? (n.path as PermModule);
