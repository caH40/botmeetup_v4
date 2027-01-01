import { DateTime } from 'luxon';

import { getDictionary } from '../i18n/index.js';
import { isActivityType } from '../utils/activity.js';
import { getPlaceLabel, type PlaceForCaption } from './announcementCaption.js';

const t = getDictionary().bot.rideon;

export type VkAnnouncementTextInput = {
  activityType: string | null;
  startAt: Date;
  timezone: string;
  description: string | null;
  distance: string;
  speed: string;
  leader: string | null;
  cancelled: boolean;
  startPlace: PlaceForCaption;
  trackUrl?: string | null;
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

export function buildVkAnnouncementText(input: VkAnnouncementTextInput): string {
  const start = DateTime.fromJSDate(input.startAt)
    .setZone(input.timezone)
    .setLocale('ru');
  const lines: string[] = [];

  if (input.cancelled) {
    lines.push(getCancelledBanner(input.activityType), '');
  }

  if (input.description?.trim()) {
    lines.push(input.description.trim(), '');
  }

  if (isActivityType(input.activityType)) {
    lines.push(`Тип активности: ${t.activityTypes[input.activityType]}`);
  }

  lines.push(`Место старта: ${getPlaceLabel(input.startPlace)}`);
  lines.push(`Дата старта: ${formatStartDate(input.startAt, input.timezone)}`);
  lines.push(`Время старта: ${start.isValid ? start.toFormat('H:mm') : '—'}`);
  lines.push(`Дистанция: ${input.distance}`);
  lines.push(
    `${input.activityType === 'run' ? t.buttonSpeedRun : t.buttonSpeed}: ${input.speed}`
  );

  if (input.leader) {
    lines.push(`Организатор: ${input.leader}`);
  }

  if (input.trackUrl) {
    lines.push(`Трек: ${input.trackUrl}`);
  }

  return lines.join('\n');
}
