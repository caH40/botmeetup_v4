import { describe, expect, it } from 'vitest';

import { parseGpx } from './gpx.js';

const GPX = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="test">
  <trk>
    <name>Test route</name>
    <trkseg>
      <trkpt lat="44.039" lon="43.061"><ele>500</ele></trkpt>
      <trkpt lat="44.040" lon="43.062"><ele>510</ele></trkpt>
      <trkpt lat="44.041" lon="43.063"><ele>505</ele></trkpt>
    </trkseg>
  </trk>
</gpx>`;

describe('parseGpx', () => {
  it('достаёт точки, дистанцию и набор высоты', () => {
    const result = parseGpx(Buffer.from(GPX));

    expect(result.points).toHaveLength(3);
    expect(result.mapPoints[0]).toEqual([43.061, 44.039, 500]);
    expect(result.distanceM).toBeGreaterThan(200);
    expect(result.elevationGainM).toBe(10);
    expect(result.avgGrade).toBeGreaterThan(0);
    expect(result.maxGrade).toBeGreaterThan(0);
    expect(result.lowestElevM).toBe(500);
    expect(result.highestElevM).toBe(510);
  });

  it('отбрасывает файлы без маршрута', () => {
    expect(() => parseGpx(Buffer.from('<gpx><wpt lat="44" lon="43" /></gpx>'))).toThrow();
    expect(() => parseGpx(Buffer.from('not xml'))).toThrow();
  });

  it('не добавляет пустую высоту в точку маршрута', () => {
    const result = parseGpx(
      Buffer.from(GPX.replace('<ele>500</ele>', ''))
    );

    expect(result.mapPoints[0]).toEqual([43.061, 44.039]);
  });
});
