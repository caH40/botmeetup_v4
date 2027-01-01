import type { Types } from 'mongoose';

import { bot } from '../bot/instance.js';
import { AnnouncementModel } from '../models/Announcement.js';
import { CommunityModel, type Community } from '../models/Community.js';
import { PlaceModel, type Place } from '../models/Place.js';
import type { AnnouncementLean } from './announcementViews.js';
import { updateAnnouncementChannelCaption } from './announcementUpdates.js';
import { getCommunityKeys } from './communityKeys.js';
import { enqueueTelegramRepostForAnnouncement } from './telegramRepost.js';
import { describeTelegramError, withTelegramRetry } from '../utils/telegramError.js';
import {
  buildWeatherSnapshot,
  getWeatherForDate,
  weatherForecastToCaption,
  type WeatherForecastLean,
} from './weather.js';
import { buildWeatherMessageText } from './weatherMessage.js';

type CommunityLean = Community & { _id: Types.ObjectId };
type PlaceLean = Place & { _id: Types.ObjectId };

const CAPTION_INTERVAL_MS = 60_000;
const WEATHER_INTERVAL_MS = 10 * 60_000;

function logError(prefix: string, error: unknown): void {
  console.error(prefix, describeTelegramError(error));
}

function isMessageNotModified(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const description = (
    error as Error & { response?: { description?: string } }
  ).response?.description;

  return (description ?? error.message).toLowerCase().includes('message is not modified');
}

function weatherChanged(
  current: AnnouncementLean['weather'],
  forecast: WeatherForecastLean
): boolean {
  if (!current) {
    return true;
  }

  return (
    (current.tempDay ?? null) !== forecast.tempDay ||
    (current.tempMin ?? null) !== forecast.tempMin ||
    (current.tempMax ?? null) !== forecast.tempMax ||
    (current.humidity ?? null) !== forecast.humidity ||
    (current.windSpeed ?? null) !== forecast.windSpeed ||
    (current.pop ?? null) !== forecast.pop ||
    (current.description ?? null) !== forecast.weatherDescription ||
    (current.icon ?? null) !== forecast.weatherIcon
  );
}

async function loadCommunity(
  id: Types.ObjectId,
  cache: Map<string, CommunityLean | null>
): Promise<CommunityLean | null> {
  const key = String(id);

  if (!cache.has(key)) {
    cache.set(
      key,
      await CommunityModel.findById(id).lean<CommunityLean>()
    );
  }

  return cache.get(key) ?? null;
}

async function loadPlace(
  id: Types.ObjectId,
  cache: Map<string, PlaceLean | null>
): Promise<PlaceLean | null> {
  const key = String(id);

  if (!cache.has(key)) {
    cache.set(key, await PlaceModel.findById(id).lean<PlaceLean>());
  }

  return cache.get(key) ?? null;
}

async function updateCaptions(): Promise<void> {
  const announcements = await AnnouncementModel.find({ status: 'published' })
    .sort({ startAt: 1 })
    .lean<AnnouncementLean[]>();
  const now = new Date();

  for (const announcement of announcements) {
    try {
      const captionChanged = await updateAnnouncementChannelCaption(
        announcement._id
      );

      if (captionChanged) {
        await enqueueTelegramRepostForAnnouncement(
          announcement._id,
          'upsert'
        );
      }
    } catch (error) {
      logError('Не удалось обновить подпись канала:', error);
    }

    if (announcement.startAt.getTime() <= now.getTime()) {
      await AnnouncementModel.updateOne(
        { _id: announcement._id, status: 'published' },
        { $set: { status: 'finished', finishedAt: now } }
      ).catch((error: unknown) => logError('Не удалось завершить объявление:', error));
    }
  }
}

async function updateWeatherMessages(): Promise<void> {
  const announcements = await AnnouncementModel.find({ status: 'published' })
    .sort({ startAt: 1 })
    .lean<AnnouncementLean[]>();
  const communityCache = new Map<string, CommunityLean | null>();
  const placeCache = new Map<string, PlaceLean | null>();

  for (const announcement of announcements) {
    if (announcement.startAt.getTime() <= Date.now()) {
      continue;
    }

    try {
      const community = await loadCommunity(announcement.communityId, communityCache);

      if (!community || !getCommunityKeys(community).canUseWeather) {
        continue;
      }

      const place = await loadPlace(announcement.weatherPlaceId, placeCache);

      if (!place) {
        continue;
      }

      const forecast = await getWeatherForDate({
        community,
        place,
        startAt: announcement.startAt,
      });

      if (!forecast) {
        continue;
      }

      const changed = weatherChanged(announcement.weather, forecast);

      if (changed) {
        await AnnouncementModel.updateOne(
          { _id: announcement._id, status: 'published' },
          { $set: { weather: buildWeatherSnapshot(forecast) } }
        );
      }

      const discussionChatId = community.discussionChatId;
      const weatherMessageId = announcement.weatherMessageId;

      if (!discussionChatId || !weatherMessageId || !changed) {
        continue;
      }

      const text = buildWeatherMessageText({
        place,
        weather: weatherForecastToCaption(forecast),
        updatedAt: forecast.fetchedAt,
        timezone: community.timezone ?? undefined,
      });

      try {
        await withTelegramRetry(() =>
          bot.telegram.editMessageText(
            discussionChatId,
            weatherMessageId,
            undefined,
            text,
            {
              parse_mode: 'HTML',
              link_preview_options: { is_disabled: true },
            }
          )
        );
      } catch (error) {
        if (!isMessageNotModified(error)) {
          logError('Не удалось обновить сообщение о погоде:', error);
        }
      }
    } catch (error) {
      logError('Не удалось обновить погоду объявления:', error);
    }
  }
}

export function startAnnouncementScheduler(): () => void {
  const runCaptions = (): void => {
    void updateCaptions().catch((error) => logError('Ошибка обновления подписей:', error));
  };
  const runWeather = (): void => {
    void updateWeatherMessages().catch((error) =>
      logError('Ошибка обновления погоды:', error)
    );
  };

  const captionTimer = setInterval(runCaptions, CAPTION_INTERVAL_MS);
  const weatherTimer = setInterval(runWeather, WEATHER_INTERVAL_MS);

  runCaptions();
  runWeather();

  return () => {
    clearInterval(captionTimer);
    clearInterval(weatherTimer);
  };
}
