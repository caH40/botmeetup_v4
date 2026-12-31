import type { Types } from 'mongoose';

import type { Announcement } from '../models/Announcement.js';
import { AnnouncementModel } from '../models/Announcement.js';
import type { Place } from '../models/Place.js';
import { PlaceModel } from '../models/Place.js';
import { PollModel } from '../models/Poll.js';
import { isActivityType } from '../utils/activity.js';
import {
  buildAnnouncementCaption,
  type WeatherForCaption,
} from './announcementCaption.js';

export type AnnouncementLean = Announcement & { _id: Types.ObjectId };
type PlaceLean = Place & { _id: Types.ObjectId };

export async function countParticipants(announcementId: Types.ObjectId): Promise<number> {
  const poll = await PollModel.findOne({ announcementId }).lean();

  return (
    poll?.votes.filter((vote) => vote.optionIds.includes(0)).length ?? 0
  );
}

export async function getAnnouncementCaption(
  announcement: AnnouncementLean
): Promise<string> {
  const ids = [announcement.startPlaceId, announcement.weatherPlaceId];
  const places = await PlaceModel.find({ _id: { $in: ids } }).lean<PlaceLean[]>();
  const startPlace = places.find(
    (place) => String(place._id) === String(announcement.startPlaceId)
  );
  const weatherPlace = places.find(
    (place) => String(place._id) === String(announcement.weatherPlaceId)
  );

  if (!startPlace || !weatherPlace) {
    throw new Error('Места объявления не найдены');
  }

  const pollQuantity = await countParticipants(announcement._id);
  const weather: WeatherForCaption | null = announcement.weather
    ? {
        tempDay: announcement.weather.tempDay,
        tempMin: announcement.weather.tempMin,
        tempMax: announcement.weather.tempMax,
        humidity: announcement.weather.humidity,
        windSpeed: announcement.weather.windSpeed,
        pop: announcement.weather.pop,
        description: announcement.weather.description ?? null,
      }
    : null;

  return buildAnnouncementCaption({
    activityType: isActivityType(announcement.activityType)
      ? announcement.activityType
      : undefined,
    startAt: announcement.startAt,
    timezone: announcement.timezone,
    description: announcement.description,
    distance: announcement.distance,
    speed: announcement.speed,
    startPlace,
    weatherPlace,
    leader: announcement.authorUsername
      ? `@${announcement.authorUsername}`
      : 'Организатор',
    pollQuantity,
    weather,
    cancelled: announcement.status === 'cancelled',
  });
}

export async function getAnnouncementCaptionById(
  announcementId: Types.ObjectId | string
): Promise<string | null> {
  const announcement = await AnnouncementModel.findById(announcementId).lean<AnnouncementLean>();

  if (!announcement) {
    return null;
  }

  return getAnnouncementCaption(announcement);
}
