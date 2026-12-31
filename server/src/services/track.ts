import { randomBytes } from 'node:crypto';
import type { Types } from 'mongoose';

import { TrackModel } from '../models/Track.js';
import { parseGpx } from '../utils/gpx.js';
import { renderTrackMapImage } from './trackMapImage.js';

export async function createTrackFromGpx(args: {
  fileName: string;
  gpx: Buffer;
}): Promise<{ _id: Types.ObjectId }> {
  const parsed = parseGpx(args.gpx);
  const image = await renderTrackMapImage(parsed.mapPoints);

  const track = await TrackModel.create({
    token: randomBytes(16).toString('hex'),
    fileName: args.fileName.slice(0, 200),
    gpx: args.gpx,
    image,
    points: parsed.mapPoints,
    distanceM: parsed.distanceM,
    elevationGainM: parsed.elevationGainM,
  });

  return { _id: track._id };
}
