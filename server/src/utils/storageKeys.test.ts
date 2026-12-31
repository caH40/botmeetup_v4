import { describe, expect, it } from 'vitest';

import {
  cancelledAnnouncementPhotoStorageKey,
  draftPhotoStorageKey,
  draftTrackStorageKeys,
  publicAnnouncementPhotoStorageKey,
  publicTrackStorageKeys,
} from './storageKeys.js';

describe('storageKeys', () => {
  it('хранит фото черновика и публикации под разными префиксами', () => {
    expect(draftPhotoStorageKey('draft-1')).toBe('drafts/draft-1/photo.jpg');
    expect(publicAnnouncementPhotoStorageKey('draft-1')).toBe(
      'public/announcements/draft-1/photo.jpg'
    );
    expect(cancelledAnnouncementPhotoStorageKey('announcement-1')).toBe(
      'public/announcements/announcement-1/cancelled.jpg'
    );
  });

  it('формирует ключи GPX и карты для черновика и публикации', () => {
    expect(draftTrackStorageKeys('abc')).toEqual({
      gpxKey: 'drafts/tracks/abc/track.gpx',
      imageKey: 'drafts/tracks/abc/track.png',
    });
    expect(publicTrackStorageKeys('abc')).toEqual({
      gpxKey: 'public/tracks/abc/track.gpx',
      imageKey: 'public/tracks/abc/track.png',
    });
  });
});
