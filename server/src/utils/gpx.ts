import { XMLParser } from 'fast-xml-parser';

import { MAX_TRACK_FILE_BYTES, MAX_TRACK_POINTS } from '../config/constants.js';
import { isValidCoords } from './coords.js';

export type TrackPoint = {
  lat: number;
  lon: number;
  ele: number | null;
};

export type ParsedTrack = {
  points: TrackPoint[];
  mapPoints: [number, number][];
  distanceM: number;
  elevationGainM: number;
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

function haversineM(a: TrackPoint, b: TrackPoint): number {
  const earthRadiusM = 6_371_008.8;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const deltaLat = ((b.lat - a.lat) * Math.PI) / 180;
  const deltaLon = ((b.lon - a.lon) * Math.PI) / 180;
  const h =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;

  return 2 * earthRadiusM * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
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

  let distanceM = 0;
  let elevationGainM = 0;

  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const current = points[index];

    distanceM += haversineM(previous, current);

    if (
      previous?.ele !== null &&
      current?.ele !== null &&
      previous?.ele !== undefined &&
      current?.ele !== undefined
    ) {
      elevationGainM += Math.max(0, current.ele - previous.ele);
    }
  }

  const mapPoints = simplifyPoints(points).map(
    (point): [number, number] => [point.lon, point.lat]
  );

  return { points, mapPoints, distanceM, elevationGainM };
}
