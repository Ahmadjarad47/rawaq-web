export type CustomerType = 'contractor' | 'developer' | 'showroom' | 'individual';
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
