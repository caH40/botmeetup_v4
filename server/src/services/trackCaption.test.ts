import { describe, expect, it } from 'vitest';

import { buildTrackPhotoCaption } from './trackCaption.js';

describe('buildTrackPhotoCaption', () => {
  it('показывает все параметры трека', () => {
    const caption = buildTrackPhotoCaption({
      distanceM: 12_345,
      elevationGainM: 321,
      avgGrade: 2.6,
      maxGrade: 7.4,
      lowestElevM: 510,
      highestElevM: 831,
    });

    expect(caption).toContain('Дистанция:</b> 12,3 км');
    expect(caption).toContain('Набор высоты:</b> +321 м');
    expect(caption).toContain('Средний градиент:</b> 2,6 %');
    expect(caption).toContain('Максимальный градиент:</b> 7,4 %');
    expect(caption).toContain('Минимальная высота:</b> 510 м');
    expect(caption).toContain('Максимальная высота:</b> 831 м');
    expect(caption).toContain('OpenStreetMap contributors');
  });

  it('оставляет дистанцию, если высотных данных нет', () => {
    const caption = buildTrackPhotoCaption({
      distanceM: 1500,
      elevationGainM: 0,
      avgGrade: null,
      maxGrade: null,
      lowestElevM: null,
      highestElevM: null,
    });

    expect(caption).toContain('Дистанция:</b> 1,5 км');
    expect(caption).not.toContain('Набор высоты');
    expect(caption).not.toContain('градиент');
    expect(caption).not.toContain('высота');
  });
});
