import axios from 'axios';
import tzLookup from 'tz-lookup';

import { env } from '../config/env.js';
import { consumeSharedQuota } from './sharedQuota.js';

const GEOCODER_URL = 'https://geocode-maps.yandex.ru/1.x/';
const GEOCODER_TIMEOUT_MS = 15_000;
const baseUrl = new URL(env.BASE_URL);
const GEOCODER_HEADERS = {
  Referer: `${baseUrl.origin}/`,
  Origin: baseUrl.origin,
};

type GeocoderGeoObject = {
  name?: string;
  description?: string;
  Point?: { pos?: string };
  metaDataProperty?: {
    GeocoderMetaData?: {
      text?: string;
    };
  };
};

type GeocoderResponse = {
  response?: {
    GeoObjectCollection?: {
      featureMember?: Array<{ GeoObject?: GeocoderGeoObject }>;
    };
  };
};

export type GeocodeResult = {
  name: string;
  description: string | null;
  text: string;
  lat: number;
  lon: number;
  timezone: string | null;
};

function timezoneFor(lat: number, lon: number): string | null {
  try {
    return tzLookup(lat, lon);
  } catch {
    return null;
  }
}

function parseGeoObject(geo: GeocoderGeoObject | undefined): GeocodeResult | null {
  if (!geo) {
    return null;
  }

  const position = geo.Point?.pos;

  if (!position) {
    return null;
  }

  const [lonRaw, latRaw] = position.split(' ');
  const lon = Number(lonRaw);
  const lat = Number(latRaw);
  const text = geo.metaDataProperty?.GeocoderMetaData?.text?.trim();
  const name = geo.name?.trim() || text;

  if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    return null;
  }

  return {
    name,
    description: geo.description?.trim() || null,
    text: text || name,
    lat,
    lon,
    timezone: timezoneFor(lat, lon),
  };
}

async function requestGeocoder(
  apiKey: string,
  geocode: string,
  results: number,
  useSharedQuota = false
): Promise<GeocodeResult[]> {
  if (useSharedQuota) {
    await consumeSharedQuota('geocoder');
  }

  try {
    const response = await axios.get<GeocoderResponse>(GEOCODER_URL, {
      params: {
        apikey: apiKey,
        geocode,
        format: 'json',
        results,
        lang: 'ru_RU',
      },
      headers: GEOCODER_HEADERS,
      timeout: GEOCODER_TIMEOUT_MS,
    });

    const members =
      response.data?.response?.GeoObjectCollection?.featureMember ?? [];

    return members
      .map((member) => parseGeoObject(member.GeoObject))
      .filter((item): item is GeocodeResult => item !== null);
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;

      if (status === 400) {
        throw new Error('Некорректный запрос к API Геокодера', { cause: error });
      }

      if (status === 403) {
        throw new Error('Ключ API Геокодера недействителен', { cause: error });
      }

      if (status === 429) {
        throw new Error('Превышен лимит запросов к API Геокодера', { cause: error });
      }
    }

    throw new Error('Не удалось обратиться к API Геокодера', { cause: error });
  }
}

export async function reverseGeocode(
  apiKey: string,
  lat: number,
  lon: number,
  useSharedQuota = false
): Promise<GeocodeResult | null> {
  const results = await requestGeocoder(
    apiKey,
    `${lon},${lat}`,
    1,
    useSharedQuota
  );

  return results[0] ?? null;
}

export async function forwardGeocode(
  apiKey: string,
  query: string,
  limit = 5,
  useSharedQuota = false
): Promise<GeocodeResult[]> {
  return requestGeocoder(apiKey, query, limit, useSharedQuota);
}
