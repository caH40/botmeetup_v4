import StaticMaps from 'staticmaps';

const MAP_WIDTH = 800;
const MAP_HEIGHT = 600;
const MAP_PADDING = 36;
const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_REQUEST_HEADER = {
  'User-Agent': 'MeetupBot/4.4 (+https://meetup-kmv.ru)',
};

export class TrackMapImageError extends Error {
  constructor() {
    super('Не удалось построить карту трека');
    this.name = 'TrackMapImageError';
  }
}

export async function renderTrackMapImage(
  points: [number, number][]
): Promise<Buffer> {
  if (points.length < 2) {
    throw new TrackMapImageError();
  }

  const lons = points.map(([lon]) => lon);
  const lats = points.map(([, lat]) => lat);
  const bounds = [
    Math.min(...lons),
    Math.min(...lats),
    Math.max(...lons),
    Math.max(...lats),
  ];

  const map = new StaticMaps({
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    paddingX: MAP_PADDING,
    paddingY: MAP_PADDING,
    tileUrl: OSM_TILE_URL,
    tileRequestHeader: TILE_REQUEST_HEADER,
    tileRequestTimeout: 20_000,
    tileRequestLimit: 2,
    zoomRange: { min: 1, max: 16 },
  });

  map.addLine({
    coords: points,
    color: '#e53935',
    width: 5,
  });

  try {
    await map.render(bounds);

    return await map.image.buffer('image/png');
  } catch {
    throw new TrackMapImageError();
  }
}
