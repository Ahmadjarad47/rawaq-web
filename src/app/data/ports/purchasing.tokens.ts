import { repoToken } from './repository';
import { PurchaseOrder } from '../../domain/purchasing/purchase-order';

export const PURCHASE_ORDERS = repoToken<PurchaseOrder>('purchase-orders');
