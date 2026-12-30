import { describe, expect, it } from 'vitest';

import { shouldMirrorWeatherPlace } from './draftPlaces.js';

describe('shouldMirrorWeatherPlace', () => {
  it('подставляет погоду, если она ещё не выбрана', () => {
    expect(shouldMirrorWeatherPlace('start', { startPlaceId: null, weatherPlaceId: null })).toBe(true);
  });

  it('поддерживает погоду равной старту при смене старта', () => {
    expect(
      shouldMirrorWeatherPlace('start', {
        startPlaceId: 'old-start',
        weatherPlaceId: 'old-start',
      })
    ).toBe(true);
  });

  it('не трогает отдельно выбранную погоду', () => {
    expect(
      shouldMirrorWeatherPlace('start', {
        startPlaceId: 'old-start',
        weatherPlaceId: 'weather-place',
      })
    ).toBe(false);
  });

  it('не срабатывает при выборе погоды и без старта', () => {
    expect(shouldMirrorWeatherPlace('weather', {})).toBe(false);
    expect(
      shouldMirrorWeatherPlace('start', {
        startPlaceId: null,
        weatherPlaceId: 'weather-place',
      })
    ).toBe(false);
  });
});
