export type TrackStorageKeys = {
  gpxKey: string;
  imageKey: string;
};

export function draftPhotoStorageKey(draftId: string): string {
  return `drafts/${draftId}/photo.jpg`;
}

export function publicAnnouncementPhotoStorageKey(draftId: string): string {
  return `public/announcements/${draftId}/photo.jpg`;
}

export function cancelledAnnouncementPhotoStorageKey(announcementId: string): string {
  return `public/announcements/${announcementId}/cancelled.jpg`;
}

export function draftTrackStorageKeys(token: string): TrackStorageKeys {
  return {
    gpxKey: `drafts/tracks/${token}/track.gpx`,
    imageKey: `drafts/tracks/${token}/track.png`,
  };
}

export function publicTrackStorageKeys(token: string): TrackStorageKeys {
  return {
    gpxKey: `public/tracks/${token}/track.gpx`,
    imageKey: `public/tracks/${token}/track.png`,
  };
}
