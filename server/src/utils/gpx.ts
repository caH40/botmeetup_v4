import { XMLParser } from 'fast-xml-parser';

import { MAX_TRACK_FILE_BYTES, MAX_TRACK_POINTS } from '../config/constants.js';
import { isValidCoords } from './coords.js';
import { getTrackStats, type TrackStats } from './trackStats.js';

export type TrackPoint = {
  lat: number;
  lon: number;
  ele: number | null;
};

export type TrackMapPoint = [lon: number, lat: number, ele?: number];

export type ParsedTrack = TrackStats & {
  points: TrackPoint[];
  mapPoints: TrackMapPoint[];
};

export class GpxParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GpxParseError';
  }
}

type GpxPoint = {
  '@_lat'?: unknown;
  '@_lon'?: unknown;
  ele?: unknown;
};

function toArray(value: unknown): unknown[] {
  if (Array.isArray(value)) {
    return value;
  }

  return value === undefined || value === null ? [] : [value];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);

    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

function extractPoints(gpx: Record<string, unknown>): GpxPoint[] {
  const result: GpxPoint[] = [];

  for (const track of toArray(gpx.trk)) {
    if (!isRecord(track)) {
      continue;
    }

    for (const segment of toArray(track.trkseg)) {
      if (!isRecord(segment)) {
        continue;
      }

      for (const point of toArray(segment.trkpt)) {
        if (isRecord(point)) {
          result.push(point as unknown as GpxPoint);
        }
      }
    }
  }

  for (const route of toArray(gpx.rte)) {
    if (!isRecord(route)) {
      continue;
    }

    for (const point of toArray(route.rtept)) {
      if (isRecord(point)) {
        result.push(point as unknown as GpxPoint);
      }
    }
  }

  return result;
}

function simplifyPoints(points: TrackPoint[]): TrackPoint[] {
  if (points.length <= MAX_TRACK_POINTS) {
    return points;
  }

  const step = Math.ceil(points.length / MAX_TRACK_POINTS);
  const simplified = points.filter((_, index) => index % step === 0);
  const last = points[points.length - 1];

  if (last && simplified[simplified.length - 1] !== last) {
    simplified.push(last);
  }

  return simplified;
}

export function parseGpx(buffer: Buffer): ParsedTrack {
  if (buffer.length > MAX_TRACK_FILE_BYTES) {
    throw new GpxParseError('GPX-файл слишком большой');
  }

  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    parseAttributeValue: true,
    parseTagValue: true,
    removeNSPrefix: true,
    processEntities: false,
    trimValues: true,
  });
  let parsed: { gpx?: Record<string, unknown> };

  try {
    parsed = parser.parse(buffer.toString('utf8')) as {
      gpx?: Record<string, unknown>;
    };
  } catch {
    throw new GpxParseError('Не удалось разобрать GPX');
  }

  const gpx = parsed.gpx;

  if (!gpx) {
    throw new GpxParseError('В файле нет GPX-маршрута');
  }

  const points: TrackPoint[] = [];

  for (const candidate of extractPoints(gpx)) {
    const lat = toFiniteNumber(candidate['@_lat']);
    const lon = toFiniteNumber(candidate['@_lon']);
    const ele = toFiniteNumber(candidate.ele);

    if (lat === null || lon === null || !isValidCoords(lat, lon)) {
      continue;
    }

    const previous = points[points.length - 1];

    if (previous && previous.lat === lat && previous.lon === lon) {
      continue;
    }

    points.push({ lat, lon, ele });
  }

  if (points.length < 2) {
    throw new GpxParseError('В GPX недостаточно точек для маршрута');
  }

  const stats = getTrackStats(points);

  const mapPoints = simplifyPoints(points).map((point): TrackMapPoint => {
    if (point.ele === null) {
      return [point.lon, point.lat];
    }

    return [point.lon, point.lat, point.ele];
  });

  return { points, mapPoints, ...stats };
}
