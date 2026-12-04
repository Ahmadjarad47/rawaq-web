import type { DoorFamily } from '../../domain/catalog/product';

/** the door each sector shows (villas, hotels, clinics, offices) — same order as SECTORS in site.data.
 *  Kept free of three.js so the home page can import it without pulling the 3D chunk. */
export const SECTOR_LOOKS: readonly { family: DoorFamily; color: string }[] = [
  { family: 'luxury', color: 'walnut' }, { family: 'modern', color: 'oak' }, { family: 'glass', color: 'white' }, { family: 'concealed', color: 'lightgrey' },
];
