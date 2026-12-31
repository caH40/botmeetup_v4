import {
  TRACK_MAX_GRADE_WINDOW_METERS,
  TRACK_MIN_GRADE_WINDOW_METERS,
} from '../config/constants.js';

export type TrackStatsPoint = {
  lat: number;
  lon: number;
  ele: number | null;
};

export type TrackStats = {
  distanceM: number;
  elevationGainM: number;
  avgGrade: number | null;
  maxGrade: number | null;
  lowestElevM: number | null;
  highestElevM: number | null;
};

type ElevatedPoint = {
  lat: number;
  lon: number;
  ele: number;
};

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function haversineDistance(a: TrackStatsPoint, b: TrackStatsPoint): number {
  const earthRadiusM = 6_371_000;
  const dLat = toRadians(b.lat - a.lat);
  const dLon = toRadians(b.lon - a.lon);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;

  return 2 * earthRadiusM * Math.asin(Math.sqrt(h));
}

function getMaxGrade(points: ElevatedPoint[]): number {
  const segmentDistances: number[] = [];
  let segmentDistance = 0;

  for (let index = 1; index < points.length; index += 1) {
    const distance = haversineDistance(points[index - 1]!, points[index]!);
    segmentDistances.push(distance);
    segmentDistance += distance;
  }

  if (segmentDistance <= 0) {
    return 0;
  }

  const minWindowDistance = Math.min(
    TRACK_MIN_GRADE_WINDOW_METERS,
    segmentDistance
  );
  let maxGrade = 0;
  let windowStart = 0;
  let windowDistance = 0;

  for (let end = 1; end < points.length; end += 1) {
    windowDistance += segmentDistances[end - 1]!;

    while (
      windowDistance > TRACK_MAX_GRADE_WINDOW_METERS &&
      windowStart < end - 1
    ) {
      windowDistance -= segmentDistances[windowStart]!;
      windowStart += 1;
    }

    if (windowDistance >= minWindowDistance && windowDistance > 0) {
      const grade =
        ((points[end]!.ele - points[windowStart]!.ele) / windowDistance) * 100;

      maxGrade = Math.max(maxGrade, grade);
    }
  }

  return maxGrade;
}

/**
 * Расчёт параметров трека по исходным точкам GPX.
 * Градиенты и высоты возвращаются как null, если в треке нет данных высоты.
 */
export function getTrackStats(points: TrackStatsPoint[]): TrackStats {
  let distanceM = 0;
  let elevationGainM = 0;
  let lowestElev: number | null = null;
  let highestElev: number | null = null;
  let hasGradientData = false;
  let maxGrade = 0;

  for (let index = 1; index < points.length; index += 1) {
    distanceM += haversineDistance(points[index - 1]!, points[index]!);
  }

  let elevationSegment: ElevatedPoint[] = [];

  const processElevationSegment = (): void => {
    if (elevationSegment.length < 2) {
      elevationSegment = [];
      return;
    }

    hasGradientData = true;

    for (let index = 1; index < elevationSegment.length; index += 1) {
      elevationGainM += Math.max(
        0,
        elevationSegment[index]!.ele - elevationSegment[index - 1]!.ele
      );
    }

    maxGrade = Math.max(maxGrade, getMaxGrade(elevationSegment));
    elevationSegment = [];
  };

  for (const point of points) {
    if (point.ele === null || !Number.isFinite(point.ele)) {
      processElevationSegment();
      continue;
    }

    elevationSegment.push({ lat: point.lat, lon: point.lon, ele: point.ele });
    lowestElev =
      lowestElev === null ? point.ele : Math.min(lowestElev, point.ele);
    highestElev =
      highestElev === null ? point.ele : Math.max(highestElev, point.ele);
  }

  processElevationSegment();

  return {
    distanceM: Math.round(distanceM),
    elevationGainM: Math.round(elevationGainM),
    avgGrade:
      hasGradientData && distanceM > 0
        ? Number(((elevationGainM / distanceM) * 100).toFixed(2))
        : null,
    maxGrade: hasGradientData ? Number(maxGrade.toFixed(1)) : null,
    lowestElevM: lowestElev === null ? null : Math.round(lowestElev),
    highestElevM: highestElev === null ? null : Math.round(highestElev),
  };
}
