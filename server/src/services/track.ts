import { randomBytes } from 'node:crypto';
import type { Types } from 'mongoose';

import { TrackModel } from '../models/Track.js';
import { parseGpx } from '../utils/gpx.js';
import {
  draftTrackStorageKeys,
  publicTrackStorageKeys,
} from '../utils/storageKeys.js';
import {
  copyStorageObject,
  deleteStorageObject,
  DRAFT_CACHE_CONTROL,
  PUBLIC_CACHE_CONTROL,
  putStorageObject,
} from './storage.js';
import { renderTrackMapImage } from './trackMapImage.js';

const GPX_CONTENT_TYPE = 'application/gpx+xml; charset=utf-8';
const TRACK_IMAGE_CONTENT_TYPE = 'image/png';

export async function createTrackFromGpx(args: {
  fileName: string;
  gpx: Buffer;
}): Promise<{ _id: Types.ObjectId }> {
  const parsed = parseGpx(args.gpx);
  const image = await renderTrackMapImage(
    parsed.mapPoints.map(([lon, lat]) => [lon, lat])
  );
  const token = randomBytes(16).toString('hex');
  const keys = draftTrackStorageKeys(token);

  try {
    await putStorageObject({
      key: keys.gpxKey,
      body: args.gpx,
      contentType: GPX_CONTENT_TYPE,
      cacheControl: DRAFT_CACHE_CONTROL,
    });
    await putStorageObject({
      key: keys.imageKey,
      body: image,
      contentType: TRACK_IMAGE_CONTENT_TYPE,
      cacheControl: DRAFT_CACHE_CONTROL,
    });

    const track = await TrackModel.create({
      token,
      fileName: args.fileName.slice(0, 200),
      gpxKey: keys.gpxKey,
      imageKey: keys.imageKey,
      points: parsed.mapPoints,
      distanceM: parsed.distanceM,
      elevationGainM: parsed.elevationGainM,
      avgGrade: parsed.avgGrade,
      maxGrade: parsed.maxGrade,
      lowestElevM: parsed.lowestElevM,
      highestElevM: parsed.highestElevM,
    });

    return { _id: track._id };
  } catch (error) {
    await Promise.allSettled([
      deleteStorageObject(keys.gpxKey),
      deleteStorageObject(keys.imageKey),
    ]);
    throw error;
  }
}

export async function promoteTrackMedia(
  trackId: Types.ObjectId | string
): Promise<void> {
  const track = await TrackModel.findById(trackId).lean();

  if (!track) {
    throw new Error('Трек не найден');
  }

  const publicKeys = publicTrackStorageKeys(track.token);

  if (track.gpxKey === publicKeys.gpxKey && track.imageKey === publicKeys.imageKey) {
    return;
  }

  if (track.gpxKey !== publicKeys.gpxKey) {
    await copyStorageObject({
      sourceKey: track.gpxKey,
      destinationKey: publicKeys.gpxKey,
      contentType: GPX_CONTENT_TYPE,
      cacheControl: PUBLIC_CACHE_CONTROL,
    });
  }

  if (track.imageKey !== publicKeys.imageKey) {
    await copyStorageObject({
      sourceKey: track.imageKey,
      destinationKey: publicKeys.imageKey,
      contentType: TRACK_IMAGE_CONTENT_TYPE,
      cacheControl: PUBLIC_CACHE_CONTROL,
    });
  }

  await TrackModel.updateOne({ _id: track._id }, { $set: publicKeys });

  const oldKeys = [track.gpxKey, track.imageKey].filter(
    (key) => key !== publicKeys.gpxKey && key !== publicKeys.imageKey
  );

  if (oldKeys.length) {
    await Promise.allSettled(oldKeys.map((key) => deleteStorageObject(key)));
  }
}
