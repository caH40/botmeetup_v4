import { bot } from '../bot/instance.js';
import type { Community } from '../models/Community.js';
import { CommunityModel } from '../models/Community.js';
import type { Types } from 'mongoose';

import { AnnouncementModel } from '../models/Announcement.js';
import { PlaceModel } from '../models/Place.js';
import { withTelegramRetry } from '../utils/telegramError.js';
import { getAnnouncementCaption, type AnnouncementLean } from './announcementViews.js';
import { buildWeatherMessageText } from './weatherMessage.js';

type CommunityLean = Community & { _id: Types.ObjectId };

function isMessageNotModified(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const description = (
    error as Error & { response?: { description?: string } }
  ).response?.description;

  return (description ?? error.message).toLowerCase().includes('message is not modified');
}

export async function updateAnnouncementChannelCaption(
  announcementId: Types.ObjectId | string
): Promise<boolean> {
  const announcement = await AnnouncementModel.findById(announcementId).lean<AnnouncementLean>();

  if (
    !announcement ||
    (announcement.status !== 'published' &&
      announcement.status !== 'finished' &&
      announcement.status !== 'cancelled')
  ) {
    return false;
  }

  const community = await CommunityModel.findById(announcement.communityId).lean<CommunityLean>();

  if (!community) {
    return false;
  }

  const caption = await getAnnouncementCaption(announcement);

  try {
    await withTelegramRetry(() =>
      bot.telegram.editMessageCaption(
        community.channelId,
        announcement.channelMessageId,
        undefined,
        caption,
        { parse_mode: 'HTML' }
      )
    );
    return true;
  } catch (error) {
    if (isMessageNotModified(error)) {
      return false;
    }

    throw error;
  }
}

export async function updateAnnouncementWeatherMessage(
  announcementId: Types.ObjectId | string
): Promise<void> {
  const announcement = await AnnouncementModel.findById(announcementId).lean<AnnouncementLean>();

  if (
    !announcement ||
    announcement.status !== 'published' ||
    !announcement.weatherMessageId
  ) {
    return;
  }

  const community = await CommunityModel.findById(announcement.communityId).lean<CommunityLean>();
  const place = await PlaceModel.findById(announcement.weatherPlaceId).lean();

  if (!community || !place) {
    return;
  }

  const text = buildWeatherMessageText({
    place,
    weather: announcement.weather
      ? {
          tempDay: announcement.weather.tempDay,
          tempMin: announcement.weather.tempMin,
          tempMax: announcement.weather.tempMax,
          humidity: announcement.weather.humidity,
          windSpeed: announcement.weather.windSpeed,
          pop: announcement.weather.pop,
          description: announcement.weather.description ?? null,
        }
      : null,
    updatedAt: announcement.weather?.updatedAt ?? null,
    timezone: community.timezone ?? undefined,
  });

  try {
    await withTelegramRetry(() =>
      bot.telegram.editMessageText(
        community.discussionChatId,
        announcement.weatherMessageId!,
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
      throw error;
    }
  }
}
