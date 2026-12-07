/** id of a customer type (master data; label key `ctype.<id>`) */
export type CustomerType = string;
/** active customer types in display order; refreshed in place from master data */
export const CUSTOMER_TYPES: CustomerType[] = ['contractor', 'developer', 'showroom', 'individual'];
/** order totals of one customer: the server sends them with the list (http); the mock derives them from the orders */
export interface CustomerTotals { orders: number; total: number; paid: number; outstanding: number }
export interface Customer {
  id: string;
  name: string;
  type: CustomerType;
  phone: string;
  email?: string;
  city?: string;
  status: 'active' | 'inactive';
  notes?: string;
  createdAt: string;
  /** http: server-computed totals (list/detail); absent for new local drafts */
  stats?: CustomerTotals;
}
