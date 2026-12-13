import { FILE_LIMITS, fileType, fitWithin } from '../../domain/files/files';

/** the file to upload: the picked one, or a JPEG the browser made from it */
export interface Prepared { blob: Blob; name: string; type: string }

const JPEG_QUALITY = 0.85;
/** below this a photo that already fits goes up as it is */
const KEEP_BYTES = 2.5 * 1024 * 1024;

const jpegName = (name: string): string => (name.replace(/\.[^.]+$/, '') || 'photo') + '.jpg';

/**
 * Makes a phone photo cheap to send before the upload (docs/modules/15-files.md section 8): a HEIC/HEIF photo (iPhone) or one larger than 2560 px / 2.5 MB is drawn upright
 * (`imageOrientation: 'from-image'`) on a canvas at most 2560 px and sent as JPEG 85 %. Anything else, or a browser that cannot decode it, sends the original: the server
 * checks the type, strips EXIF and scales again in any case.
 */
export async function shrinkImage(file: File, maxSide: number = FILE_LIMITS.maxSide): Promise<Prepared> {
  const type = fileType(file);
  const original: Prepared = { blob: file, name: file.name || 'photo.jpg', type };
  const heic = type === 'image/heic' || type === 'image/heif';
  if (!type.startsWith('image/') || typeof createImageBitmap !== 'function' || typeof document === 'undefined') return original;
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { return original; }
  try {
    const size = fitWithin(bitmap.width, bitmap.height, maxSide);
    const scaled = size.width !== bitmap.width || size.height !== bitmap.height;
    if (!heic && !scaled && file.size <= KEEP_BYTES) return original;
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return original;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.drawImage(bitmap, 0, 0, size.width, size.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', JPEG_QUALITY));
    return blob && (heic || blob.size < file.size) ? { blob, name: jpegName(original.name), type: 'image/jpeg' } : original;
  } finally {
    bitmap.close();
  }
}
