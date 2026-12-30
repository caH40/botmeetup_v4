import { describe, expect, it } from 'vitest';

import {
  getActivityDistanceOptions,
  getActivitySpeedOptions,
  isActivityType,
  normalizeActivityType,
} from './activity.js';

describe('activity types', () => {
  it('распознаёт типы активностей', () => {
    expect(isActivityType('road')).toBe(true);
    expect(isActivityType('run')).toBe(true);
    expect(isActivityType('swim')).toBe(false);
    expect(isActivityType(null)).toBe(false);
  });

  it('для старых записей без типа использует шоссе', () => {
    expect(normalizeActivityType(undefined)).toBe('road');
    expect(normalizeActivityType('unknown')).toBe('road');
  });

  it('подбирает дистанции для бега', () => {
    expect(getActivityDistanceOptions('run')).toContain('42,2км');
    expect(getActivityDistanceOptions('run')).not.toContain('200+км');
    expect(getActivityDistanceOptions('mtb')).toContain('200+км');
  });

  it('подбирает темп для бега и скорость для велосипедов', () => {
    expect(getActivitySpeedOptions('run')).toContain('5:30/км');
    expect(getActivitySpeedOptions('gravel')).toContain('25км/ч');
  });
});
