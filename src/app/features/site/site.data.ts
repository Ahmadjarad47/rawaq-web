import { DoorFamily } from '../../domain/catalog/product';

export type SectorId = 'villas' | 'hotels' | 'clinics' | 'offices';
export const SECTORS: { id: SectorId; icon: string }[] = [
  { id: 'villas', icon: 'villa' }, { id: 'hotels', icon: 'hotel' }, { id: 'clinics', icon: 'clinic' }, { id: 'offices', icon: 'office' },
];

export interface SiteProject {
  id: string;
  sector: SectorId;
  ar: string; en: string;
  cityAr: string; cityEn: string;
  doors: number;
  year: number;
  family: DoorFamily;
  color: string;
}
export const PROJECTS: SiteProject[] = [
  { id: 'j1', sector: 'villas', ar: 'فيلا القرين', en: 'Al-Qurain Villa', cityAr: 'القرين', cityEn: 'Al-Qurain', doors: 24, year: 2026, family: 'luxury', color: 'walnut' },
  { id: 'j2', sector: 'hotels', ar: 'فندق الخليج – السالمية', en: 'Gulf Hotel – Salmiya', cityAr: 'السالمية', cityEn: 'Salmiya', doors: 140, year: 2025, family: 'modern', color: 'oak' },
  { id: 'j3', sector: 'clinics', ar: 'مركز النور الطبي', en: 'Al-Noor Medical Center', cityAr: 'حولي', cityEn: 'Hawalli', doors: 56, year: 2026, family: 'glass', color: 'white' },
  { id: 'j4', sector: 'offices', ar: 'أبراج الشرق للمكاتب', en: 'Sharq Office Towers', cityAr: 'مدينة الكويت', cityEn: 'Kuwait City', doors: 210, year: 2025, family: 'concealed', color: 'lightgrey' },
  { id: 'j5', sector: 'villas', ar: 'فلل مشرف السكنية', en: 'Mishref Residences', cityAr: 'مشرف', cityEn: 'Mishref', doors: 88, year: 2026, family: 'engraved', color: 'beige' },
  { id: 'j6', sector: 'hotels', ar: 'منتجع الخيران', en: 'Khairan Resort', cityAr: 'الخيران', cityEn: 'Khairan', doors: 96, year: 2025, family: 'sliding', color: 'black' },
];

export const CONTACT = {
  phone: '+965 2290 0000',
  whatsapp: '96522900000',
  email: 'sales@rawaq-kuwait.example',
};
