import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import sharp from 'sharp';

const RIBBON_PATH = fileURLToPath(
  new URL('../../assets/cancelled-ribbon.png', import.meta.url)
);

let ribbonPromise: Promise<Buffer> | null = null;

function loadRibbon(): Promise<Buffer> {
  ribbonPromise ??= readFile(RIBBON_PATH);

  return ribbonPromise;
}

export async function withCancelledRibbon(photo: Buffer): Promise<Buffer> {
  const rotated = await sharp(photo).rotate().toBuffer({ resolveWithObject: true });
  const { width } = rotated.info;

  if (!width) {
    throw new Error('Не удалось определить ширину изображения объявления');
  }

  const ribbon = await sharp(await loadRibbon()).resize({ width }).png().toBuffer();

  return sharp(rotated.data)
    .composite([{ input: ribbon, top: 0, left: 0 }])
    .jpeg({ quality: 90 })
    .toBuffer();
}
