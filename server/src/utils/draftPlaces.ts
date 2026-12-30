type DraftPlaceIds = {
  startPlaceId?: unknown;
  weatherPlaceId?: unknown;
};

/**
 * Погода по умолчанию берётся из места старта.
 * Отдельный выбор погоды не перезаписывается.
 */
export function shouldMirrorWeatherPlace(
  entity: 'start' | 'weather',
  draft: DraftPlaceIds
): boolean {
  if (entity !== 'start') {
    return false;
  }

  if (!draft.weatherPlaceId) {
    return true;
  }

  return (
    Boolean(draft.startPlaceId) &&
    String(draft.weatherPlaceId) === String(draft.startPlaceId)
  );
}
