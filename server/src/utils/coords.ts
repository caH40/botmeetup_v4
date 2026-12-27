const DEFAULT_PRECISION = 5;

export type Coords = {
  lat: number;
  lon: number;
};

export function isValidCoords(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

/** Ключ для дедупликации точки (примерно до метра при 5 знаках). */
export function makeCoordKey(lat: number, lon: number, precision = DEFAULT_PRECISION): string {
  return `${lat.toFixed(precision)},${lon.toFixed(precision)}`;
}
