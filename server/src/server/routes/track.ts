import { Router } from 'express';

import { AnnouncementModel } from '../../models/Announcement.js';
import { CommunityModel } from '../../models/Community.js';
import { TrackModel } from '../../models/Track.js';
import { getCommunityKeys } from '../../services/communityKeys.js';
import { HttpError } from '../../utils/http.js';
import { toBuffer } from '../../utils/mongoBuffer.js';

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
  const keys = getCommunityKeys(community);

  res.json({
    track: {
      token: track.token,
      fileName: track.fileName,
      distanceM: track.distanceM,
      elevationGainM: track.elevationGainM,
      points: track.points,
      imageUrl: `/api/track/${track.token}/image`,
    },
    map: {
      yandexMapsApiKey: keys.effective.yandexMapsApiKey,
    },
    community: {
      title: community.title,
    },
  });
});

trackRouter.get('/:token/image', async (req, res) => {
  const { track } = await findPublishedTrack(String(req.params.token ?? ''));

  res.type('image/png').send(toBuffer(track.image));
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
  res.send(toBuffer(track.gpx));
});
