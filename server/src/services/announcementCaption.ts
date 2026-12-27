import { DateTime } from 'luxon';

import { escapeHtml } from '../utils/html.js';
import { formatTimeLeft } from '../utils/time.js';

export type PlaceForCaption = {
  name: string;
  description?: string | null;
  text?: string | null;
  coords?: { lat: number; lon: number } | null;
};

export type WeatherForCaption = {
  tempDay?: number | null;
  tempMin?: number | null;
  tempMax?: number | null;
  humidity?: number | null;
  windSpeed?: number | null;
  pop?: number | null;
  description?: string | null;
};

export type AnnouncementCaptionInput = {
  startAt: Date;
  timezone: string;
  description?: string | null;
  distance?: string | null;
  speed?: string | null;
  startPlace: PlaceForCaption;
  weatherPlace: PlaceForCaption;
  leader: string;
  pollQuantity: number;
  weather?: WeatherForCaption | null;
  now?: Date;
};

export function getPlaceLabel(
  place: Pick<PlaceForCaption, 'name' | 'description' | 'text'>
): string {
  const label = [place.description, place.name].filter(Boolean).join(' ').trim();

  return label || place.text || place.name || '—';
}

export function getYandexMapLink(
  coords?: { lat: number; lon: number } | null
): string {
  if (!coords) {
    return 'https://yandex.ru/maps/';
  }

  return `https://yandex.ru/maps/?pt=${coords.lon},${coords.lat}&z=16&l=map`;
}

export function formatTemperature(value: number | null | undefined): string | null {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return null;
  }

  const rounded = Math.round(value);

  return `${rounded >= 0 ? '+' : ''}${rounded}°C`;
}

export function formatWeatherInline(
  weather: WeatherForCaption | null | undefined
): string | null {
  if (!weather) {
    return null;
  }

  const parts: string[] = [];

  if (weather.description) {
    parts.push(escapeHtml(weather.description));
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

export function buildAnnouncementCaption(input: AnnouncementCaptionInput): string {
  const start = DateTime.fromJSDate(input.startAt).setZone(input.timezone).setLocale('ru');
  const dateLabel = start.isValid
    ? (() => {
        const label = start.toFormat('ccc, dd.MM.yyyy');

        return label.charAt(0).toUpperCase() + label.slice(1);
      })()
    : input.startAt.toLocaleDateString('ru-RU');
  const timeLabel = start.isValid ? start.toFormat('H:mm') : '—';
  const leader = escapeHtml(input.leader);
  const description = escapeHtml(input.description?.trim() || 'Детали заезда:');
  const startLink = getYandexMapLink(input.startPlace.coords);
  const weatherLink = getYandexMapLink(input.weatherPlace.coords);
  const weatherText = formatWeatherInline(input.weather);

  const lines = [
    description,
    `<b>Место старта:</b> <a href='${startLink}'>${escapeHtml(getPlaceLabel(input.startPlace))}</a>;`,
    `<b>Дата заезда:</b> ${dateLabel};`,
    `<b>Время старта:</b> ${timeLabel};`,
    `<b>Осталось до старта:</b> ${formatTimeLeft(input.startAt, input.now)};`,
    `<b>Дистанция:</b> ${escapeHtml(input.distance ?? '')};`,
    `<b>Темп:</b> ${escapeHtml(input.speed ?? '')};`,
  ];

  if (weatherText) {
    lines.push(
      `<b>Погода (<a href='${weatherLink}'>${escapeHtml(getPlaceLabel(input.weatherPlace))}</a>):</b> ${weatherText};`
    );
  }

  lines.push(`<b>Организатор заезда:</b> ${leader};`);
  lines.push(`<b>Количество участников:</b> ${input.pollQuantity}`);

  return lines.join('\n');
}
