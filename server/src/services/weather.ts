import axios from 'axios';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { DateTime } from 'luxon';
import type { Types } from 'mongoose';

import { env } from '../config/env.js';
import {
  WEATHER_FAST_INTERVAL_HOURS,
  WEATHER_FAST_REFRESH_HOURS,
  WEATHER_MEDIUM_INTERVAL_HOURS,
  WEATHER_MEDIUM_REFRESH_HOURS,
  WEATHER_SLOW_INTERVAL_HOURS,
  WEATHER_TTL_DAYS_AFTER_DATE,
} from '../config/constants.js';
import type { Community } from '../models/Community.js';
import type { Place } from '../models/Place.js';
import type { WeatherForecast } from '../models/WeatherForecast.js';
import { WeatherForecastModel } from '../models/WeatherForecast.js';
import { normalizeProxyUrl } from '../utils/proxy.js';
import { toLocalDate } from '../utils/time.js';
import { getCommunityKeys } from './communityKeys.js';
import { consumeSharedQuota } from './sharedQuota.js';
import type { WeatherForCaption } from './announcementCaption.js';

const FORECAST_URL = 'https://api.openweathermap.org/data/2.5/forecast';
const ONE_CALL_DAILY_URL = 'https://api.openweathermap.org/data/4.0/onecall/timeline/1day';
const REQUEST_TIMEOUT_MS = 15_000;

const proxyUrl = normalizeProxyUrl(env.PROXY);
const proxyAgent = proxyUrl ? new HttpsProxyAgent(proxyUrl) : undefined;

export type WeatherForecastLean = WeatherForecast & { _id: Types.ObjectId };
export type WeatherForecastData = Omit<
  WeatherForecast,
  'placeId' | 'createdAt' | 'updatedAt'
>;

type ForecastPlace = Pick<Place, 'coords'> & { _id: Types.ObjectId };

type OwmForecastEntry = {
  dt?: number;
  main?: {
    temp?: number;
    feels_like?: number;
    temp_min?: number;
    temp_max?: number;
    pressure?: number;
    humidity?: number;
  };
  weather?: Array<{
    id?: number;
    main?: string;
    description?: string;
    icon?: string;
  }>;
  wind?: { speed?: number; deg?: number; gust?: number };
  clouds?: { all?: number };
  pop?: number;
};

type OwmForecastResponse = {
  list?: OwmForecastEntry[];
};

type OneCallDailyRecord = {
  dt?: number;
  temp?: {
    day?: number;
    min?: number;
    max?: number;
    night?: number;
    eve?: number;
    morn?: number;
  };
  feels_like?: { day?: number; night?: number; eve?: number; morn?: number } | number;
  pressure?: number;
  humidity?: number;
  wind_speed?: number;
  wind_deg?: number;
  clouds?: number;
  pop?: number;
  uvi?: number;
  weather?: Array<{
    id?: number;
    main?: string;
    description?: string;
    icon?: string;
  }>;
};

type OneCallDailyResponse = {
  data?: OneCallDailyRecord[];
};

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function getRefreshIntervalHours(startAt: Date, now: Date): number {
  const hoursToStart = (startAt.getTime() - now.getTime()) / 3_600_000;

  if (hoursToStart <= WEATHER_FAST_REFRESH_HOURS) {
    return WEATHER_FAST_INTERVAL_HOURS;
  }

  if (hoursToStart <= WEATHER_MEDIUM_REFRESH_HOURS) {
    return WEATHER_MEDIUM_INTERVAL_HOURS;
  }

  return WEATHER_SLOW_INTERVAL_HOURS;
}

async function fetchForecast(
  apiKey: string,
  coords: { lat: number; lon: number } | null | undefined,
  targetDate: string,
  timezone: string,
  useSharedQuota = false,
  now = new Date()
): Promise<OwmForecastResponse | null> {
  if (!coords) {
    return null;
  }

  if (useSharedQuota) {
    await consumeSharedQuota('openweather', now);
  }

  try {
    const response = await axios.get<OwmForecastResponse>(FORECAST_URL, {
      params: {
        lat: coords.lat,
        lon: coords.lon,
        units: 'metric',
        lang: 'ru',
        appid: apiKey,
      },
      timeout: REQUEST_TIMEOUT_MS,
      ...(proxyAgent ? { httpAgent: proxyAgent, httpsAgent: proxyAgent } : {}),
    });

    const entries = response.data.list ?? [];
    const matches = entries.filter((entry) => {
      if (typeof entry.dt !== 'number') {
        return false;
      }

      return (
        DateTime.fromSeconds(entry.dt).setZone(timezone).toFormat('yyyy-MM-dd') ===
        targetDate
      );
    });

    if (!matches.length) {
      return null;
    }

    const noon = 12 * 60;
    const best = matches.reduce((current, candidate) => {
      const currentLocal = DateTime.fromSeconds(current.dt ?? 0).setZone(timezone);
      const candidateLocal = DateTime.fromSeconds(candidate.dt ?? 0).setZone(timezone);
      const currentDiff = Math.abs(currentLocal.hour * 60 + currentLocal.minute - noon);
      const candidateDiff = Math.abs(
        candidateLocal.hour * 60 + candidateLocal.minute - noon
      );

      return candidateDiff < currentDiff ? candidate : current;
    });
    const main = best.main ?? {};
    const weather = best.weather?.[0] ?? {};

    return {
      list: [
        {
          dt: best.dt,
          main: {
            temp: numberOrNull(main.temp) ?? undefined,
            feels_like: numberOrNull(main.feels_like) ?? undefined,
            temp_min: numberOrNull(main.temp_min) ?? undefined,
            temp_max: numberOrNull(main.temp_max) ?? undefined,
            pressure: numberOrNull(main.pressure) ?? undefined,
            humidity: numberOrNull(main.humidity) ?? undefined,
          },
          weather: [
            {
              id: numberOrNull(weather.id) ?? undefined,
              main: weather.main,
              description: weather.description,
              icon: weather.icon,
            },
          ],
          wind: {
            speed: numberOrNull(best.wind?.speed) ?? undefined,
            deg: numberOrNull(best.wind?.deg) ?? undefined,
            gust: numberOrNull(best.wind?.gust) ?? undefined,
          },
          clouds: { all: numberOrNull(best.clouds?.all) ?? undefined },
          pop: numberOrNull(best.pop) ?? undefined,
        },
      ],
    };
  } catch (error) {
    const reason = axios.isAxiosError(error)
      ? error.response?.status ?? error.code ?? error.name
      : error instanceof Error
        ? error.name
        : 'unknown';

    console.error('Не удалось получить прогноз OpenWeatherMap:', reason);

    return null;
  }
}

async function fetchOneCallForecast(args: {
  apiKey: string;
  lat: number;
  lon: number;
  targetDate: string;
  timezone: string;
  now: Date;
  useSharedQuota?: boolean;
}): Promise<WeatherForecastData | null> {
  const targetStart = DateTime.fromISO(args.targetDate, {
    zone: args.timezone,
  }).startOf('day');

  if (!targetStart.isValid) {
    return null;
  }

  if (args.useSharedQuota) {
    await consumeSharedQuota('openweather', args.now);
  }

  let response;

  try {
    response = await axios.get<OneCallDailyResponse>(ONE_CALL_DAILY_URL, {
      params: {
        lat: args.lat,
        lon: args.lon,
        units: 'metric',
        lang: 'ru',
        appid: args.apiKey,
        start: targetStart.toSeconds(),
      },
      timeout: REQUEST_TIMEOUT_MS,
      ...(proxyAgent ? { httpAgent: proxyAgent, httpsAgent: proxyAgent } : {}),
    });
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;

      if (status !== 401 && status !== 403) {
        console.error(
          'Не удалось получить прогноз One Call OpenWeatherMap:',
          status ?? error.code ?? error.name
        );
      }
    }

    return null;
  }

  const records = response.data.data ?? [];
  const match = records.find((record) => {
    if (typeof record.dt !== 'number') {
      return false;
    }

    return (
      DateTime.fromSeconds(record.dt).setZone(args.timezone).toFormat('yyyy-MM-dd') ===
      args.targetDate
    );
  });

  if (!match) {
    return null;
  }

  const temp = match.temp ?? {};
  const feelsLike =
    typeof match.feels_like === 'number'
      ? match.feels_like
      : match.feels_like?.day;
  const weather = match.weather?.[0];

  return {
    date: args.targetDate,
    timezone: args.timezone,
    fetchedAt: args.now,
    expiresAt: DateTime.fromISO(args.targetDate, { zone: args.timezone })
      .plus({ days: WEATHER_TTL_DAYS_AFTER_DATE })
      .toJSDate(),
    tempDay: numberOrNull(temp.day),
    tempMin: numberOrNull(temp.min),
    tempMax: numberOrNull(temp.max),
    feelsLikeDay: numberOrNull(feelsLike),
    humidity: numberOrNull(match.humidity),
    pressure: numberOrNull(match.pressure),
    windSpeed: numberOrNull(match.wind_speed),
    windGust: null,
    windDeg: numberOrNull(match.wind_deg),
    clouds: numberOrNull(match.clouds),
    pop: numberOrNull(match.pop),
    uvi: numberOrNull(match.uvi),
    weatherId: numberOrNull(weather?.id),
    weatherMain: weather?.main ?? null,
    weatherDescription: weather?.description ?? null,
    weatherIcon: weather?.icon ?? null,
    api: 'onecall-4',
  };
}

function normalizeForecast(
  response: OwmForecastResponse,
  targetDate: string,
  timezone: string,
  now: Date
): WeatherForecastData | null {
  const entry = response.list?.[0];

  if (!entry) {
    return null;
  }

  const weather = entry.weather?.[0];
  const expiresAt = DateTime.fromISO(targetDate, { zone: timezone })
    .plus({ days: WEATHER_TTL_DAYS_AFTER_DATE })
    .toJSDate();

  return {
    date: targetDate,
    timezone,
    fetchedAt: now,
    expiresAt,
    tempDay: numberOrNull(entry.main?.temp),
    tempMin: numberOrNull(entry.main?.temp_min),
    tempMax: numberOrNull(entry.main?.temp_max),
    feelsLikeDay: numberOrNull(entry.main?.feels_like),
    humidity: numberOrNull(entry.main?.humidity),
    pressure: numberOrNull(entry.main?.pressure),
    windSpeed: numberOrNull(entry.wind?.speed),
    windGust: numberOrNull(entry.wind?.gust),
    windDeg: numberOrNull(entry.wind?.deg),
    clouds: numberOrNull(entry.clouds?.all),
    pop: numberOrNull(entry.pop),
    uvi: null,
    weatherId: numberOrNull(weather?.id),
    weatherMain: weather?.main ?? null,
    weatherDescription: weather?.description ?? null,
    weatherIcon: weather?.icon ?? null,
    api: 'owm-2.5',
  };
}

export async function fetchWeatherData(args: {
  apiKey: string;
  lat: number;
  lon: number;
  targetDate: string;
  timezone: string;
  now?: Date;
  useSharedQuota?: boolean;
}): Promise<WeatherForecastData | null> {
  const now = args.now ?? new Date();
  const oneCall = await fetchOneCallForecast({
    apiKey: args.apiKey,
    lat: args.lat,
    lon: args.lon,
    targetDate: args.targetDate,
    timezone: args.timezone,
    now,
    useSharedQuota: args.useSharedQuota,
  });

  if (oneCall) {
    return oneCall;
  }

  const raw = await fetchForecast(
    args.apiKey,
    { lat: args.lat, lon: args.lon },
    args.targetDate,
    args.timezone,
    args.useSharedQuota,
    now
  );

  if (!raw) {
    return null;
  }

  return normalizeForecast(raw, args.targetDate, args.timezone, now);
}

export async function getWeatherForDate(args: {
  community: Community;
  place: ForecastPlace;
  startAt: Date;
  now?: Date;
  forceRefresh?: boolean;
}): Promise<WeatherForecastLean | null> {
  const now = args.now ?? new Date();
  const timezone = args.community.timezone ?? '';

  if (!timezone) {
    return null;
  }

  const targetDate = toLocalDate(args.startAt, timezone);
  const existing = await WeatherForecastModel.findOne({
    placeId: args.place._id,
    date: targetDate,
  }).lean<WeatherForecastLean>();
  const keys = getCommunityKeys(args.community);
  const apiKey = keys.effective.openWeatherApiKey;

  if (!apiKey) {
    return existing;
  }

  if (
    !args.forceRefresh &&
    existing &&
    now.getTime() - existing.fetchedAt.getTime() <
      getRefreshIntervalHours(args.startAt, now) * 3_600_000
  ) {
    return existing;
  }

  const coords = args.place.coords;

  if (!coords) {
    return existing;
  }

  const normalized = await fetchWeatherData({
    apiKey,
    lat: coords.lat,
    lon: coords.lon,
    targetDate,
    timezone,
    now,
    useSharedQuota: !keys.own.openWeatherApiKey,
  });

  if (!normalized) {
    return existing;
  }

  const updated = await WeatherForecastModel.findOneAndUpdate(
    { placeId: args.place._id, date: targetDate },
    { $set: { ...normalized, placeId: args.place._id } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  ).lean<WeatherForecastLean>();

  return updated;
}

export function weatherForecastToCaption(
  forecast: WeatherForecastLean | null
): WeatherForCaption | null {
  if (!forecast) {
    return null;
  }

  return {
    tempDay: forecast.tempDay,
    tempMin: forecast.tempMin,
    tempMax: forecast.tempMax,
    humidity: forecast.humidity,
    windSpeed: forecast.windSpeed,
    pop: forecast.pop,
    description: forecast.weatherDescription,
  };
}

export function buildWeatherSnapshot(forecast: WeatherForecastLean | null) {
  if (!forecast) {
    return null;
  }

  return {
    tempDay: forecast.tempDay,
    tempMin: forecast.tempMin,
    tempMax: forecast.tempMax,
    humidity: forecast.humidity,
    windSpeed: forecast.windSpeed,
    pop: forecast.pop,
    description: forecast.weatherDescription,
    icon: forecast.weatherIcon,
    updatedAt: forecast.fetchedAt,
  };
}
