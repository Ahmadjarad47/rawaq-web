/** id of a customer type (master data; label key `ctype.<id>`) */
export type CustomerType = string;
/** active customer types in display order; refreshed in place from master data */
export const CUSTOMER_TYPES: CustomerType[] = ['contractor', 'developer', 'showroom', 'individual'];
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
}
