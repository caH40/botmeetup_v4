import { DateTime } from 'luxon';

import { getDictionary } from '../i18n/index.js';
import { isActivityType } from '../utils/activity.js';
import {
  formatTemperature,
  getPlaceLabel,
  getYandexMapLink,
  type PlaceForCaption,
  type WeatherForCaption,
} from './announcementCaption.js';

const t = getDictionary().bot.rideon;

export type VkAnnouncementTextInput = {
  activityType: string | null;
  startAt: Date;
  timezone: string;
  description: string | null;
  distance: string;
  speed: string;
  cancelled: boolean;
  startPlace: PlaceForCaption;
  trackUrl?: string | null;
  telegramPostUrl?: string | null;
  weather?: WeatherForCaption | null;
};

function formatStartDate(startAt: Date, timezone: string): string {
  const start = DateTime.fromJSDate(startAt).setZone(timezone).setLocale('ru');

  if (!start.isValid) {
    return startAt.toLocaleDateString('ru-RU');
  }

  const date = start.toFormat('ccc, dd.MM.yyyy');

  return date.charAt(0).toUpperCase() + date.slice(1);
}

function getCancelledBanner(activityType: string | null): string {
  if (activityType === 'run') {
    return t.cancelledBannerRun;
  }

  if (activityType === 'hiking') {
    return t.cancelledBannerHiking;
  }

  return t.cancelledBannerRide;
}

function getActivityEmoji(activityType: string | null): string {
  if (activityType === 'run') {
    return '🏃';
  }

  if (activityType === 'hiking') {
    return '🥾';
  }

  if (
    activityType === 'road' ||
    activityType === 'mtb' ||
    activityType === 'gravel'
  ) {
    return '🚴';
  }

  return '📣';
}

function formatVkWeather(weather: WeatherForCaption | null | undefined): string | null {
  if (!weather) {
    return null;
  }

  const parts: string[] = [];

  if (weather.description) {
    parts.push(weather.description);
  }

  const tempDay = formatTemperature(weather.tempDay);
  const tempMin = formatTemperature(weather.tempMin);
  const tempMax = formatTemperature(weather.tempMax);

  if (tempDay) {
    parts.push(
      tempMin && tempMax
        ? `${tempDay} (от ${tempMin} до ${tempMax})`
        : tempDay
    );
  } else if (tempMin && tempMax) {
    parts.push(`от ${tempMin} до ${tempMax}`);
  }

  if (weather.windSpeed !== null && weather.windSpeed !== undefined) {
    parts.push(`ветер ${Math.round(weather.windSpeed)} м/с`);
  }

  if (weather.humidity !== null && weather.humidity !== undefined) {
    parts.push(`влажность ${Math.round(weather.humidity)}%`);
  }

  if (weather.pop !== null && weather.pop !== undefined) {
    parts.push(`осадки ${Math.round(weather.pop * 100)}%`);
  }

  return parts.length ? parts.join(', ') : null;
}

export function buildVkAnnouncementText(input: VkAnnouncementTextInput): string {
  const start = DateTime.fromJSDate(input.startAt)
    .setZone(input.timezone)
    .setLocale('ru');
  const lines: string[] = [];

  if (input.cancelled) {
    lines.push(getCancelledBanner(input.activityType), '');
  }

  if (input.description?.trim()) {
    lines.push(`${getActivityEmoji(input.activityType)} ${input.description.trim()}`, '');
  }

  if (isActivityType(input.activityType)) {
    lines.push(`📌 Тип активности: ${t.activityTypes[input.activityType]}`);
  }

  lines.push(`📍 Место старта: ${getPlaceLabel(input.startPlace)}`);

  if (input.startPlace.coords) {
    lines.push(`🧭 Открыть в навигаторе: ${getYandexMapLink(input.startPlace.coords)}`);
  }

  lines.push(`📅 Дата старта: ${formatStartDate(input.startAt, input.timezone)}`);
  lines.push(`🕒 Время старта: ${start.isValid ? start.toFormat('H:mm') : '—'}`);
  lines.push(`📏 Дистанция: ${input.distance}`);
  lines.push(
    `⚡ ${input.activityType === 'run' ? t.buttonSpeedRun : t.buttonSpeed}: ${input.speed}`
  );

  const weatherText = formatVkWeather(input.weather);

  if (weatherText) {
    lines.push(`🌦 Погода: ${weatherText}`);
  }

  if (input.trackUrl) {
    lines.push(`🗺 Трек: ${input.trackUrl}`);
  }

  if (input.telegramPostUrl) {
    lines.push(
      '',
      '🔗 Открыть анонс и обсуждение в Telegram:',
      input.telegramPostUrl
    );
  }

  return lines.join('\n');
}
