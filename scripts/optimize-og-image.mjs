/**
 * Compress social preview art for WhatsApp/Telegram (target < 300 KB JPEG).
 * Source: web/public/branding/og-image.png → og-image.jpg (1200×630)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const brandingDir = path.join(root, 'web', 'public', 'branding');
const src = path.join(brandingDir, 'og-image.png');
const dest = path.join(brandingDir, 'og-image.jpg');

if (!fs.existsSync(src)) {
  console.log('optimize-og-image: og-image.png missing, skipping');
  process.exit(0);
}

await sharp(src)
  .resize(1200, 630, { fit: 'cover', position: 'centre' })
  .jpeg({ quality: 82, mozjpeg: true })
  .toFile(dest);

const kb = Math.round(fs.statSync(dest).size / 1024);
console.log(`optimize-og-image: wrote og-image.jpg (${kb} KB)`);
