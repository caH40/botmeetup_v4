import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';

import type { AnnouncementLean } from '../services/announcementViews.js';
import { buildTemplateDraftFields } from './templateDraft.js';

describe('buildTemplateDraftFields', () => {
  it('копирует поля завершённого объявления и очищает дату и время старта', () => {
    const source = {
      activityType: 'run',
      distance: '10км',
      speed: '5:00/км',
      description: 'Утренняя пробежка',
      trackId: new Types.ObjectId(),
      startPlaceId: new Types.ObjectId(),
      weatherPlaceId: new Types.ObjectId(),
      photoKey: 'public/announcements/old/photo.jpg',
    } as AnnouncementLean;

    const fields = buildTemplateDraftFields(
      source,
      'drafts/new-draft/photo.jpg'
    );

    expect(fields).toEqual({
      activityType: 'run',
      date: null,
      time: null,
      distance: '10км',
      speed: '5:00/км',
      description: 'Утренняя пробежка',
      photoKey: 'drafts/new-draft/photo.jpg',
      trackId: source.trackId,
      startPlaceId: source.startPlaceId,
      weatherPlaceId: source.weatherPlaceId,
      step: null,
    });
  });
});
