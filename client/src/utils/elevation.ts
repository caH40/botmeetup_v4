const EARTH_RADIUS_M = 6_371_000;

type Coordinate = {
  lat: number;
  lon: number;
};

export type ElevationProfilePoint = {
  distanceM: number;
  elevationM: number;
  lat: number;
  lon: number;
};

export type ElevationProfile = {
  points: ElevationProfilePoint[];
  totalDistanceM: number;
  minElevationM: number;
  maxElevationM: number;
};

export type ElevationSample = ElevationProfilePoint & {
  gradientPercent: number | null;
};

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function distanceM(a: Coordinate, b: Coordinate): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLon = toRadians(b.lon - a.lon);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;

  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

export function buildElevationProfile(
  trackPoints: readonly (readonly (number | undefined)[])[]
): ElevationProfile {
  const points: ElevationProfilePoint[] = [];
  let totalDistanceM = 0;
  let previous: Coordinate | null = null;
  let minElevationM = Number.POSITIVE_INFINITY;
  let maxElevationM = Number.NEGATIVE_INFINITY;

  for (const point of trackPoints) {
    const lon = point[0];
    const lat = point[1];

    if (lon === undefined || lat === undefined || !Number.isFinite(lon) || !Number.isFinite(lat)) {
      continue;
    }

    if (previous) {
      totalDistanceM += distanceM(previous, { lat, lon });
    }

    previous = { lat, lon };

    const elevationM = point[2];

    if (
      elevationM === undefined ||
      elevationM === null ||
      !Number.isFinite(elevationM)
    ) {
      continue;
    }

    points.push({ distanceM: totalDistanceM, elevationM, lat, lon });
    minElevationM = Math.min(minElevationM, elevationM);
    maxElevationM = Math.max(maxElevationM, elevationM);
  }

  if (points.length < 2) {
    return {
      points: [],
      totalDistanceM,
      minElevationM: 0,
      maxElevationM: 0,
    };
  }

  return {
    points,
    totalDistanceM,
    minElevationM,
    maxElevationM,
  };
}

export function sampleElevationProfile(
  profile: ElevationProfile,
  requestedDistanceM: number
): ElevationSample | null {
  const points = profile.points;

  if (points.length === 0) {
    return null;
  }

  const first = points[0]!;
  const last = points[points.length - 1]!;
  const distance = Math.min(
    Math.max(requestedDistanceM, first.distanceM),
    last.distanceM
  );

  if (distance <= first.distanceM) {
    return { ...first, gradientPercent: null };
  }

  if (distance >= last.distanceM) {
    return { ...last, gradientPercent: null };
  }

  let low = 0;
  let high = points.length - 1;

  while (low + 1 < high) {
    const middle = Math.floor((low + high) / 2);

    if (points[middle]!.distanceM <= distance) {
      low = middle;
    } else {
      high = middle;
    }
  }

  const start = points[low]!;
  const end = points[high]!;
  const span = end.distanceM - start.distanceM;
  const ratio = span > 0 ? (distance - start.distanceM) / span : 0;

  return {
    distanceM: distance,
    elevationM: start.elevationM + (end.elevationM - start.elevationM) * ratio,
    lat: start.lat + (end.lat - start.lat) * ratio,
    lon: start.lon + (end.lon - start.lon) * ratio,
    gradientPercent: span > 0 ? ((end.elevationM - start.elevationM) / span) * 100 : null,
  };
}
