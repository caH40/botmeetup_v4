import { describe, expect, it } from 'vitest';

import {
  getActivityDistanceOptions,
  getActivityOptionGroup,
  getActivitySpeedOptions,
  getCommunityActivityTypes,
  isActivityType,
  normalizeActivityType,
} from './activity.js';

describe('activity types', () => {
  it('распознаёт типы активностей', () => {
    expect(isActivityType('road')).toBe(true);
    expect(isActivityType('run')).toBe(true);
    expect(isActivityType('hiking')).toBe(true);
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
    expect(getActivityDistanceOptions('hiking')).toContain('50км');
    expect(getActivitySpeedOptions('hiking')).toContain('4км/ч');
  });

  it('разделяет наборы полей по группам активности', () => {
    expect(getActivityOptionGroup('road')).toBe('cycling');
    expect(getActivityOptionGroup('mtb')).toBe('cycling');
    expect(getActivityOptionGroup('run')).toBe('run');
    expect(getActivityOptionGroup('hiking')).toBe('hiking');
  });

  it('возвращает все типы для старых сообществ', () => {
    expect(getCommunityActivityTypes(undefined)).toEqual([
      'road',
      'mtb',
      'gravel',
      'run',
      'hiking',
    ]);
    expect(getCommunityActivityTypes({ activityTypes: [] })).toHaveLength(5);
  });

  it('оставляет только разрешённые типы канала в стабильном порядке', () => {
    expect(
      getCommunityActivityTypes({
        activityTypes: ['hiking', 'road', 'unknown'],
      })
    ).toEqual(['road', 'hiking']);
  });
});
