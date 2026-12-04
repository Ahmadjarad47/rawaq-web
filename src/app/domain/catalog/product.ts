export type DoorType = 'PVC' | 'WPVC';
export type DoorFamily = 'plain' | 'engraved' | 'modern' | 'decorative' | 'concealed' | 'sliding' | 'luxury' | 'glass';
export const DOOR_FAMILIES: DoorFamily[] = ['plain', 'engraved', 'modern', 'decorative', 'concealed', 'sliding', 'luxury', 'glass'];
export const DOOR_COLORS = [
  { id: 'white', ar: 'أبيض', en: 'White', hex: '#f5f3ef' },
  { id: 'lightgrey', ar: 'رمادي فاتح', en: 'Light grey', hex: '#c9c9c7' },
  { id: 'beige', ar: 'بيج', en: 'Beige', hex: '#d9c7a6' },
  { id: 'walnut', ar: 'جوزي', en: 'Walnut', hex: '#6b4a32' },
  { id: 'oak', ar: 'بلوط', en: 'Oak', hex: '#b88a55' },
  { id: 'black', ar: 'أسود', en: 'Black', hex: '#24211f' },
] as const;
export type DoorColorId = (typeof DOOR_COLORS)[number]['id'];
export interface Product {
  id: string;
  type: DoorType;
  family: DoorFamily;
  name: string;
  nameEn: string;
  /** default size in cm */
  width: number;
  height: number;
  /** unit price in KWD */
  price: number;
  colors: DoorColorId[];
  active: boolean;
  description?: string;
}
