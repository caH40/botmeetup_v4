import { describe, expect, it } from 'vitest';

import { getTrackStats } from './trackStats.js';

describe('getTrackStats', () => {
  it('рассчитывает дистанцию, высоты и градиенты', () => {
    const stats = getTrackStats([
      { lat: 0, lon: 0, ele: 100 },
      { lat: 0.0005, lon: 0, ele: 105 },
      { lat: 0.001, lon: 0, ele: 110 },
    ]);

    expect(stats.distanceM).toBe(111);
    expect(stats.elevationGainM).toBe(10);
    expect(stats.avgGrade).toBe(8.99);
    expect(stats.maxGrade).toBe(9);
    expect(stats.lowestElevM).toBe(100);
    expect(stats.highestElevM).toBe(110);
  });

  it('не рассчитывает высотные параметры без данных высоты', () => {
    const stats = getTrackStats([
      { lat: 0, lon: 0, ele: null },
      { lat: 0.0005, lon: 0, ele: null },
    ]);

    expect(stats.distanceM).toBe(56);
    expect(stats.elevationGainM).toBe(0);
    expect(stats.avgGrade).toBeNull();
    expect(stats.maxGrade).toBeNull();
    expect(stats.lowestElevM).toBeNull();
    expect(stats.highestElevM).toBeNull();
  });

  it('не соединяет высотные сегменты через точку без высоты', () => {
    const stats = getTrackStats([
      { lat: 0, lon: 0, ele: 100 },
      { lat: 0.0005, lon: 0, ele: null },
      { lat: 0.001, lon: 0, ele: 200 },
    ]);

    expect(stats.elevationGainM).toBe(0);
    expect(stats.avgGrade).toBeNull();
    expect(stats.maxGrade).toBeNull();
    expect(stats.lowestElevM).toBe(100);
    expect(stats.highestElevM).toBe(200);
  });
});
