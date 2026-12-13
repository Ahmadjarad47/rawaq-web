/**
 * Attachments (docs/modules/15-files.md): photos, documents (PDF or a scanned image) and signatures on any record. Pure types and rules, no Angular.
 * The bytes are never public: the office reads them through `GET /files/{id}/content|thumbnail` with its token; a customer only uploads (public pages).
 */

export type AttachmentOwnerType =
  | 'order' | 'job' | 'service-ticket' | 'door-unit' | 'survey' | 'survey-opening' | 'review' | 'customer' | 'quote' | 'contract-project';
export type AttachmentKind = 'photo' | 'document' | 'signature';
export type AttachmentSource = 'staff' | 'public';
export type SignerRole = 'customer' | 'technician' | 'storekeeper';
export const SIGNER_ROLES: readonly SignerRole[] = ['customer', 'technician', 'storekeeper'];

export interface AttachmentOwner { type: AttachmentOwnerType; id: string }

export interface AttachmentSigner { name: string; role: SignerRole; signedAt: string }

export interface Attachment {
  id: string;
  ownerType: AttachmentOwnerType;
  ownerId: string;
  kind: AttachmentKind;
  source: AttachmentSource;
  originalName: string;
  contentType: string;
  size: number;
  width?: number | null;
  height?: number | null;
  caption?: string | null;
  hasThumbnail: boolean;
  signer?: AttachmentSigner | null;
  createdAt: string;
  uploadedBy?: string | null;
  uploadedByName?: string | null;
  version: string;
}

/** what a public page reads before it offers a photo picker (`GET /public/files/limits`) */
export interface PublicFileLimits { photoLimit: number; maxPhotoBytes: number; accept: string[] }

/** R5 and R6 of the spec: the same numbers as the server (it checks them again) */
export const FILE_LIMITS = {
  photoBytes: 15 * 1024 * 1024,
  documentBytes: 20 * 1024 * 1024,
  publicPhotoBytes: 10 * 1024 * 1024,
  photos: 40,
  documents: 20,
  signatures: 5,
  /** a phone photo is scaled to this before the upload (the server does it again) */
  maxSide: 2560,
} as const;

export const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp';
export const DOCUMENT_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';

/** owners a signature can go on (R12) */
export const SIGNABLE: readonly AttachmentOwnerType[] = ['job', 'service-ticket', 'order', 'survey'];

export const isImage = (a: Pick<Attachment, 'contentType'>): boolean => a.contentType.startsWith('image/');
export const isPdf = (a: Pick<Attachment, 'contentType'>): boolean => a.contentType === 'application/pdf';

/** the largest file a kind takes */
export const maxBytesFor = (kind: AttachmentKind, isPublic = false): number =>
  kind === 'document' ? FILE_LIMITS.documentBytes : kind === 'signature' ? 1024 * 1024 : isPublic ? FILE_LIMITS.publicPhotoBytes : FILE_LIMITS.photoBytes;

/** the type the browser reports, or the extension when it reports none (some Android pickers) */
export function fileType(f: { type: string; name: string }): string {
  if (f.type) return f.type.toLowerCase();
  const ext = f.name.toLowerCase().split('.').pop() ?? '';
  return ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf', heic: 'image/heic', heif: 'image/heif' } as Record<string, string>)[ext] ?? '';
}

/** whether the picked file can go up as this kind (HEIC only after the browser turned it into JPEG) */
export function acceptsFile(kind: AttachmentKind, f: { type: string; name: string }): boolean {
  const t = fileType(f);
  return kind === 'document' ? DOCUMENT_ACCEPT.split(',').includes(t) : PHOTO_ACCEPT.split(',').includes(t);
}

/** 1.2 MB / 340 KB / 12 B (Latin digits in both languages) */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/** the photos first (newest last), then the documents, then the signatures */
export function sortAttachments(list: readonly Attachment[]): Attachment[] {
  const rank: Record<AttachmentKind, number> = { photo: 0, document: 1, signature: 2 };
  return [...list].sort((a, b) => rank[a.kind] - rank[b.kind] || a.createdAt.localeCompare(b.createdAt));
}

/** the size of an image scaled so its longest side is at most `max` (unchanged when it already fits) */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= max || longest === 0) return { width, height };
  const k = max / longest;
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

/** the share of a pad that is ink (0..1) from RGBA pixels: a visibly dark, not transparent pixel (the server checks 0.2 % again) */
export function inkRatio(rgba: ArrayLike<number>): number {
  let ink = 0;
  const n = Math.floor(rgba.length / 4);
  for (let i = 0; i < n; i++) {
    const a = rgba[i * 4 + 3] / 255;
    const lum = (0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]) * a + 255 * (1 - a);
    if (lum < 200) ink++;
  }
  return n ? ink / n : 0;
}
export const MIN_SIGNATURE_INK = 0.002;

/** the permission module whose keys guard an owner's attachments (spec 15 section 3; the server checks the same) */
export function ownerModule(type: AttachmentOwnerType): 'orders' | 'delivery' | 'aftersales' | 'quotes' | 'customers' {
  switch (type) {
    case 'order': case 'contract-project': return 'orders';
    case 'job': return 'delivery';
    case 'service-ticket': case 'door-unit': case 'review': return 'aftersales';
    case 'survey': case 'survey-opening': case 'quote': return 'quotes';
    default: return 'customers';
  }
}

/** the settings section `files` (setup.edit): the customer signature on a done delivery / installation job, and the photos a customer may add from a public page (0..10, 0 = off) */
export interface FileSettings { requireDeliverySignature: boolean; requireInstallationSignature: boolean; publicPhotoLimit: number }
export const DEFAULT_FILE_SETTINGS: FileSettings = { requireDeliverySignature: false, requireInstallationSignature: false, publicPhotoLimit: 5 };
export const PUBLIC_PHOTO_LIMIT_MAX = 10;
export const fileSettingsProblems = (f: FileSettings): string[] =>
  Number.isInteger(f.publicPhotoLimit) && f.publicPhotoLimit >= 0 && f.publicPhotoLimit <= PUBLIC_PHOTO_LIMIT_MAX ? [] : ['publicPhotoLimit'];
/** whether a done job of this kind needs the customer's signature */
export const signatureRequired = (f: FileSettings | undefined, kind: 'delivery' | 'installation'): boolean =>
  !!f && (kind === 'installation' ? f.requireInstallationSignature : f.requireDeliverySignature);
