import { DateTime } from 'luxon';

import { escapeHtml } from '../utils/html.js';
import {
  formatTemperature,
  getPlaceLabel,
  getYandexMapLink,
  type PlaceForCaption,
  type WeatherForCaption,
} from './announcementCaption.js';

export function buildWeatherMessageText(args: {
  place: PlaceForCaption;
  weather: WeatherForCaption | null;
  updatedAt?: Date | null;
  timezone?: string;
}): string {
  const placeLink = getYandexMapLink(args.place.coords);
  const lines = [
    `<b>Место мониторинга:</b> <a href='${placeLink}'>${escapeHtml(getPlaceLabel(args.place))}</a>`,
  ];

  if (!args.weather) {
    lines.push('Прогноз на дату старта пока недоступен. Он появится позже.');
    return lines.join('\n');
  }

  const weather = args.weather;
  const tempDay = formatTemperature(weather.tempDay);
  const tempMin = formatTemperature(weather.tempMin);
  const tempMax = formatTemperature(weather.tempMax);

  if (tempDay) {
    lines.push(
      `<b>Температура:</b> ${tempDay}${
        tempMin && tempMax ? ` (от ${tempMin} до ${tempMax})` : ''
      }`
    );
  }

  if (weather.humidity !== null && weather.humidity !== undefined) {
    lines.push(`<b>Влажность:</b> ${Math.round(weather.humidity)}%`);
  }

  if (weather.windSpeed !== null && weather.windSpeed !== undefined) {
    lines.push(`<b>Ветер:</b> ${Math.round(weather.windSpeed)} м/с`);
  }

  if (weather.pop !== null && weather.pop !== undefined) {
    lines.push(`<b>Осадки:</b> ${Math.round(weather.pop * 100)}%`);
  }

  if (weather.description) {
    lines.push(`<b>Описание:</b> ${escapeHtml(weather.description)}`);
  }

  if (args.updatedAt) {
    const timezone = args.timezone;
    const updated = DateTime.fromJSDate(args.updatedAt).setZone(timezone ?? 'UTC');

    if (updated.isValid) {
      lines.push(`<b>Обновлено:</b> ${updated.toFormat('dd.MM.yyyy HH:mm')}`);
    }
  }

  return lines.join('\n');
}
