// Builds the default Open Graph image (1200x630) from the home hero render.
// usage: node tools/og-image.mjs
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';

mkdirSync('public/og', { recursive: true });
const info = await sharp('public/renders/hero/hero-1.webp')
  .resize(1200, 630, { fit: 'cover', position: 'centre' })
  .jpeg({ quality: 82, mozjpeg: true })
  .toFile('public/og/og-default.jpg');
console.log(`[og] public/og/og-default.jpg ${info.width}x${info.height} ${info.size} bytes`);
