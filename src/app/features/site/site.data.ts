import { signal } from '@angular/core';
import { CONTACT, ContactInfo, PHOTOS, PROJECTS, SECTORS, SitePhoto, SiteProject, SiteSector, onSiteContent } from '../../domain/site/site-content';

/** public-site content lives in the domain layer (edited as master data in the admin); re-exported for the site pages */
export * from '../../domain/site/site-content';

/**
 * Signal reads of the live values. Pages use these and not the plain constants: a page may be drawn before the admin's latest values arrive
 * (slow API), and a constant read once would then keep the old phone number on screen.
 */
const revision = signal(0);
onSiteContent(() => revision.update((v) => v + 1));
export const contactInfo = (): ContactInfo => { revision(); return { ...CONTACT }; };
export const siteProjects = (): SiteProject[] => { revision(); return [...PROJECTS]; };
export const sitePhoto = (slot: string): SitePhoto | undefined => { revision(); return PHOTOS[slot]; };
export const siteSectors = (): SiteSector[] => { revision(); return [...SECTORS]; };
