import type { AnnouncementLean } from '../services/announcementViews.js';
import type { Draft } from '../models/Draft.js';

export function buildTemplateDraftFields(
  source: AnnouncementLean,
  photoKey: string
): Partial<Draft> {
  return {
    activityType: source.activityType,
    date: null,
    time: null,
    distance: source.distance,
    speed: source.speed,
    description: source.description,
    photoKey,
    trackId: source.trackId ?? null,
    startPlaceId: source.startPlaceId,
    weatherPlaceId: source.weatherPlaceId,
    step: null,
  };
}
