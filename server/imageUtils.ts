import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { UPLOADS_DIR } from './pdf.js';
import { safeResolveInside } from './utils.js';

/**
 * Automatically removes light/solid backgrounds from uploaded signature images
 * and saves them as a transparent PNG inside UPLOADS_DIR.
 */
export async function processSignatureTransparentPng(originalFilename: string): Promise<string> {
  const safeOriginal = path.basename(originalFilename);
  const inputPath = safeResolveInside(UPLOADS_DIR, safeOriginal);
  if (!inputPath || !fs.existsSync(inputPath)) {
    throw new Error('File tanda tangan tidak ditemukan.');
  }

  const inputBuffer = await fs.promises.readFile(inputPath);
  const { data, info } = await sharp(inputBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const width = info.width;
  const height = info.height;
  const channels = info.channels; // 4 (RGBA)

  // Sample four corners to estimate paper/background color if bright & neutral
  const cornerCoords = [
    [0, 0],
    [Math.max(0, width - 1), 0],
    [0, Math.max(0, height - 1)],
    [Math.max(0, width - 1), Math.max(0, height - 1)],
  ];
  let bgR = 255;
  let bgG = 255;
  let bgB = 255;
  let lightCornerCount = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;

  for (const [cx, cy] of cornerCoords) {
    const idx = (cy * width + cx) * channels;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const a = data[idx + 3];
    if (a < 30) continue;
    const avg = (r + g + b) / 3;
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    if (avg > 170 && spread < 45) {
      sumR += r;
      sumG += g;
      sumB += b;
      lightCornerCount++;
    }
  }

  if (lightCornerCount > 0) {
    bgR = Math.round(sumR / lightCornerCount);
    bgG = Math.round(sumG / lightCornerCount);
    bgB = Math.round(sumB / lightCornerCount);
  }

  const output = Buffer.from(data);
  for (let i = 0; i < output.length; i += channels) {
    const a = output[i + 3];
    if (a === 0) continue;

    const r = output[i];
    const g = output[i + 1];
    const b = output[i + 2];
    const brightness = (r + g + b) / 3;
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    const distToBg = Math.sqrt((r - bgR) ** 2 + (g - bgG) ** 2 + (b - bgB) ** 2);

    // Pure white / near-background neutral pixels become fully transparent
    if ((brightness >= 232 && spread <= 32) || (lightCornerCount > 0 && distToBg <= 36 && brightness >= 165)) {
      output[i + 3] = 0;
    } else if ((brightness >= 195 && spread <= 38) || (lightCornerCount > 0 && distToBg <= 62 && brightness >= 145)) {
      // Smooth anti-aliased edge feathering
      const ratio = lightCornerCount > 0
        ? Math.min(1, Math.max(0, (62 - distToBg) / 26))
        : Math.min(1, Math.max(0, (brightness - 195) / 37));
      output[i + 3] = Math.round(a * (1 - ratio));
    }
  }

  const outFilename = `ttd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.png`;
  const outPath = safeResolveInside(UPLOADS_DIR, outFilename);
  if (!outPath) {
    throw new Error('Lokasi penyimpanan tanda tangan tidak valid.');
  }

  await sharp(output, {
    raw: { width, height, channels: 4 },
  })
    .png()
    .toFile(outPath);

  if (outPath !== inputPath) {
    fs.unlink(inputPath, () => {});
  }

  return outFilename;
}
