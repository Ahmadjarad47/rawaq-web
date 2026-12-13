import { describe, expect, it } from 'vitest';
import { Attachment, acceptsFile, fileType, fitWithin, formatBytes, inkRatio, maxBytesFor, sortAttachments } from './files';

const a = (kind: Attachment['kind'], createdAt: string): Attachment => ({
  id: kind + createdAt, ownerType: 'order', ownerId: 'o', kind, source: 'staff', originalName: 'x', contentType: 'image/jpeg', size: 1, hasThumbnail: true, createdAt, version: '1',
});

describe('files domain', () => {
  it('formats sizes with Latin digits', () => {
    expect(formatBytes(12)).toBe('12 B');
    expect(formatBytes(340 * 1024)).toBe('340 KB');
    expect(formatBytes(1.25 * 1024 * 1024)).toBe('1.3 MB');
  });

  it('knows the type from the extension when the browser gives none', () => {
    expect(fileType({ type: '', name: 'IMG_1.HEIC' })).toBe('image/heic');
    expect(fileType({ type: 'image/PNG', name: 'a' })).toBe('image/png');
    expect(acceptsFile('photo', { type: 'application/pdf', name: 'a.pdf' })).toBe(false);
    expect(acceptsFile('document', { type: '', name: 'a.pdf' })).toBe(true);
    expect(acceptsFile('photo', { type: 'image/heic', name: 'a.heic' })).toBe(false);
  });

  it('has the limits of the spec', () => {
    expect(maxBytesFor('photo')).toBe(15 * 1024 * 1024);
    expect(maxBytesFor('photo', true)).toBe(10 * 1024 * 1024);
    expect(maxBytesFor('document')).toBe(20 * 1024 * 1024);
  });

  it('scales the longest side and keeps a small image', () => {
    expect(fitWithin(4000, 3000, 2560)).toEqual({ width: 2560, height: 1920 });
    expect(fitWithin(800, 600, 2560)).toEqual({ width: 800, height: 600 });
  });

  it('sorts photos, then documents, then signatures, oldest first', () => {
    const sorted = sortAttachments([a('signature', '1'), a('photo', '3'), a('document', '2'), a('photo', '2')]);
    expect(sorted.map((x) => x.id)).toEqual(['photo2', 'photo3', 'document2', 'signature1']);
  });

  it('measures the ink of a pad: transparent is blank, black is ink', () => {
    expect(inkRatio([0, 0, 0, 0, 0, 0, 0, 0])).toBe(0);
    expect(inkRatio([0, 0, 0, 255, 255, 255, 255, 255])).toBe(0.5);
  });
});
