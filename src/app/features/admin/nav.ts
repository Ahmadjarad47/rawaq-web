export interface NavItem { path: string; key: string; icon: string; group: 'main' | 'sales' | 'factory' | 'finance' | 'admin'; }
export const NAV: NavItem[] = [
  { path: 'dashboard', key: 'nav.dashboard', icon: 'dashboard', group: 'main' },
  { path: 'quotes', key: 'nav.quotes', icon: 'catalog', group: 'sales' },
  { path: 'orders', key: 'nav.orders', icon: 'orders', group: 'sales' },
  { path: 'customers', key: 'nav.customers', icon: 'customers', group: 'sales' },
  { path: 'catalog', key: 'nav.catalog', icon: 'catalog', group: 'sales' },
  { path: 'contacts', key: 'nav.contacts', icon: 'contacts', group: 'sales' },
  { path: 'stock', key: 'nav.stock', icon: 'stock', group: 'factory' },
  { path: 'bom', key: 'nav.bom', icon: 'bom', group: 'factory' },
  { path: 'purchasing', key: 'nav.purchasing', icon: 'purchase', group: 'factory' },
  { path: 'vouchers', key: 'nav.vouchers', icon: 'voucher', group: 'factory' },
  { path: 'production', key: 'nav.production', icon: 'production', group: 'factory' },
  { path: 'quality', key: 'nav.quality', icon: 'quality', group: 'factory' },
  { path: 'delivery', key: 'nav.delivery', icon: 'delivery', group: 'factory' },
  { path: 'accounting', key: 'nav.accounting', icon: 'accounting', group: 'finance' },
  { path: 'assistant', key: 'nav.assistant', icon: 'ai', group: 'finance' },
  { path: 'users', key: 'nav.users', icon: 'users', group: 'admin' },
];
