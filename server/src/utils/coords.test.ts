import { describe, expect, it } from 'vitest';

import { isValidCoords, makeCoordKey } from './coords.js';

describe('coords', () => {
  it('нормализует координаты для дедупликации', () => {
    expect(makeCoordKey(44.05102885974911, 43.06401614147949)).toBe('44.05103,43.06402');
  });

  it('проверяет диапазоны координат', () => {
    expect(isValidCoords(44.05, 43.06)).toBe(true);
    expect(isValidCoords(91, 0)).toBe(false);
    expect(isValidCoords(0, -181)).toBe(false);
    expect(isValidCoords(Number.NaN, 0)).toBe(false);
  });
});
