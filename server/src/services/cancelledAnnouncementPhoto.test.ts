import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { withCancelledRibbon } from './cancelledAnnouncementPhoto.js';

describe('withCancelledRibbon', () => {
  it('накладывает красную ленту сверху и сохраняет размеры фото', async () => {
    const original = await sharp({
      create: {
        width: 600,
        height: 400,
        channels: 3,
        background: { r: 20, g: 80, b: 120 },
      },
    })
      .png()
      .toBuffer();

    const result = await withCancelledRibbon(original);
    const metadata = await sharp(result).metadata();

    expect(metadata.format).toBe('jpeg');
    expect(metadata.width).toBe(600);
    expect(metadata.height).toBe(400);

    const { data, info } = await sharp(result)
      .raw()
      .toBuffer({ resolveWithObject: true });

    const pixel = (x: number, y: number): [number, number, number] => {
      const offset = (y * info.width + x) * info.channels;

      return [data[offset]!, data[offset + 1]!, data[offset + 2]!];
    };

    const [ribbonRed, ribbonGreen, ribbonBlue] = pixel(10, 10);
    expect(ribbonRed).toBeGreaterThan(150);
    expect(ribbonGreen).toBeLessThan(100);
    expect(ribbonBlue).toBeLessThan(100);

    const [photoRed, , photoBlue] = pixel(10, 100);
    expect(photoRed).toBeLessThan(100);
    expect(photoBlue).toBeGreaterThan(70);
  });
});
