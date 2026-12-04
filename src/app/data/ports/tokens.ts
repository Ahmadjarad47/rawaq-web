import { repoToken } from './repository';
import { Customer } from '../../domain/customers/customer';
import { Product } from '../../domain/catalog/product';
import { Order } from '../../domain/orders/order';
import { StockItem, StockMove } from '../../domain/stock/stock';
import { Voucher } from '../../domain/vouchers/voucher';
import { Contact } from '../../domain/contacts/contact';
import { CostProfile } from '../../domain/accounting/accounting';
import { Activity } from '../../domain/activity/activity';

export const CUSTOMERS = repoToken<Customer>('customers');
export const PRODUCTS = repoToken<Product>('products');
export const ORDERS = repoToken<Order>('orders');
export const STOCK_ITEMS = repoToken<StockItem>('stock');
export const STOCK_MOVES = repoToken<StockMove>('stock-moves');
export const VOUCHERS = repoToken<Voucher>('vouchers');
export const CONTACTS = repoToken<Contact>('contacts');
export const COST_PROFILES = repoToken<CostProfile>('costs');
export const ACTIVITIES = repoToken<Activity>('activities');
