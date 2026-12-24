// Builds the default share image (Open Graph, 1200x630): the company logo, charcoal on linen.
// The logo stays inside the middle 630x630, because WhatsApp crops small previews to a square.
// Changing the picture? Rename OUT and DEFAULT_OG_IMAGE (core/seo/seo.service.ts) too: WhatsApp and others cache by address.
// usage: node tools/og-image.mjs
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';

const OUT = 'public/og/og-logo.png';
const CHARCOAL = '#1C1C1A';
const LINEN = '#F2EDE4';

mkdirSync('public/og', { recursive: true });
// dark ink on white -> the ink becomes the alpha channel, so the logo takes the site's exact colours
const { data: ink, info: size } = await sharp('public/logo.jpg')
  .greyscale().negate().normalise()
  .toColourspace('b-w').raw().toBuffer({ resolveWithObject: true });
const logo = await sharp({ create: { width: size.width, height: size.height, channels: 3, background: CHARCOAL } })
  .joinChannel(ink, { raw: { width: size.width, height: size.height, channels: 1 } })
  .png().toBuffer();
const info = await sharp({ create: { width: 1200, height: 630, channels: 3, background: LINEN } })
  .composite([{ input: logo, gravity: 'centre' }])
  .png({ palette: true, colours: 32 })
  .toFile(OUT);
console.log(`[og] ${OUT} ${info.width}x${info.height} ${info.size} bytes`);
