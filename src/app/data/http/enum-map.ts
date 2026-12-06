/** SPA enums are snake_case, the API's are kebab-case; lookup kinds are camelCase in the SPA and kebab-case in the API. */
export const snakeToKebab = (v: string): string => v.replace(/_/g, '-');
export const kebabToSnake = (v: string): string => v.replace(/-/g, '_');
export const camelToKebab = (v: string): string => v.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
export const kebabToCamel = (v: string): string => v.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());

/** `in_progress` ↔ `in-progress`, `on_the_way` ↔ `on-the-way` */
export const enumToApi = <T extends string>(v: T): string => snakeToKebab(v);
export const enumFromApi = <T extends string>(v: string): T => kebabToSnake(v) as T;

/** lookup kinds: `customerType` ↔ `customer-type` */
export const lookupKindToApi = (v: string): string => camelToKebab(v);
export const lookupKindFromApi = (v: string): string => kebabToCamel(v);

/** activity kinds differ by name in one place: the SPA's `pay` is the API's `payment` */
const ACTIVITY_TO_API: Record<string, string> = { pay: 'payment' };
const ACTIVITY_FROM_API: Record<string, string> = { payment: 'pay' };
export const activityKindToApi = (v: string): string => ACTIVITY_TO_API[v] ?? snakeToKebab(v);
export const activityKindFromApi = (v: string): string => ACTIVITY_FROM_API[v] ?? kebabToSnake(v);
