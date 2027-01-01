import { Router } from 'express';

import { AnnouncementModel } from '../../models/Announcement.js';
import { CommunityModel } from '../../models/Community.js';
import { TrackModel } from '../../models/Track.js';
import { buildPublicStorageUrl, getStorageObject } from '../../services/storage.js';
import { parseGpx } from '../../utils/gpx.js';
import { HttpError } from '../../utils/http.js';

export const trackRouter = Router();

async function findPublishedTrack(token: string) {
  if (!/^[a-f0-9]{32}$/.test(token)) {
    throw new HttpError(404, 'Трек не найден');
  }

  const track = await TrackModel.findOne({ token }).lean();

  if (!track) {
    throw new HttpError(404, 'Трек не найден');
  }

  const announcement = await AnnouncementModel.findOne({
    trackId: track._id,
    status: { $in: ['published', 'finished'] },
  }).lean();

  if (!announcement) {
    throw new HttpError(404, 'Трек не найден');
  }

  const community = await CommunityModel.findOne({ _id: announcement.communityId }).lean();

  if (!community) {
    throw new HttpError(404, 'Трек не найден');
  }

  return { track, community };
}

trackRouter.get('/:token', async (req, res) => {
  const { track, community } = await findPublishedTrack(String(req.params.token ?? ''));
  let points: [number, number, number?][] = track.points.map(
    (point): [number, number, number?] => {
      const lon = Number(point[0]);
      const lat = Number(point[1]);
      const elevation = point[2];

      return elevation === undefined || elevation === null
        ? [lon, lat]
        : [lon, lat, Number(elevation)];
    }
  );

  if (!points.some((point) => Number.isFinite(point[2]))) {
    try {
      points = parseGpx(await getStorageObject(track.gpxKey)).mapPoints;
    } catch (error) {
      console.error(
        'Не удалось восстановить профиль высоты трека:',
        error instanceof Error ? error.message : 'unknown'
      );
    }
  }

  res.json({
    track: {
      token: track.token,
      fileName: track.fileName,
      distanceM: track.distanceM,
      elevationGainM: track.elevationGainM,
      avgGrade: track.avgGrade ?? null,
      maxGrade: track.maxGrade ?? null,
      lowestElevM: track.lowestElevM ?? null,
      highestElevM: track.highestElevM ?? null,
      points,
      imageUrl: buildPublicStorageUrl(track.imageKey),
    },
    community: {
      title: community.title,
    },
  });
});

trackRouter.get('/:token/image', async (req, res) => {
  const { track } = await findPublishedTrack(String(req.params.token ?? ''));

  res.type('image/png').send(await getStorageObject(track.imageKey));
});

trackRouter.get('/:token/gpx', async (req, res) => {
  const { track } = await findPublishedTrack(String(req.params.token ?? ''));
  const originalName = track.fileName || 'track.gpx';
  const asciiName = originalName.replace(/[^a-zA-Z0-9._ -]/g, '_').replace(/^\.+/, '');

  res.setHeader('Content-Type', 'application/gpx+xml; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${asciiName || 'track.gpx'}"; filename*=UTF-8''${encodeURIComponent(originalName)}`
  );
  res.send(await getStorageObject(track.gpxKey));
});
