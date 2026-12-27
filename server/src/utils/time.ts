import { DateTime } from 'luxon';
import tzLookup from 'tz-lookup';

import {
  DATE_WINDOW_DAYS,
  TIME_END_MINUTES,
  TIME_START_MINUTES,
  TIME_STEP_MINUTES,
} from '../config/constants.js';

export type DateOption = {
  date: string;
  label: string;
};

export function getDateOptions(
  now: Date,
  timezone: string,
  days = DATE_WINDOW_DAYS
): DateOption[] {
  const base = DateTime.fromJSDate(now).setZone(timezone).setLocale('ru');

  if (!base.isValid) {
    throw new Error(`Неверная таймзона: ${timezone}`);
  }

  const startOfDay = base.startOf('day');
  const options: DateOption[] = [];

  for (let index = 0; index < days; index += 1) {
    const day = startOfDay.plus({ days: index });
    const label = day.toFormat('ccc, dd.MM.yyyy');

    options.push({
      date: day.toFormat('yyyy-MM-dd'),
      label: label.charAt(0).toUpperCase() + label.slice(1),
    });
  }

  return options;
}

export function getTimeOptions(): string[] {
  const options: string[] = [];

  for (let total = TIME_START_MINUTES; total <= TIME_END_MINUTES; total += TIME_STEP_MINUTES) {
    const hours = Math.floor(total / 60);
    const minutes = total % 60;
    options.push(`${hours}:${String(minutes).padStart(2, '0')}`);
  }

  return options;
}

/** Локальные дата и время сообщества -> UTC-момент старта. */
export function buildStartAt(date: string, time: string, timezone: string): Date {
  const start = DateTime.fromFormat(`${date} ${time}`, 'yyyy-MM-dd H:mm', { zone: timezone });

  if (!start.isValid) {
    throw new Error(`Не удалось разобрать дату/время старта: ${date} ${time} (${timezone})`);
  }

  return start.toJSDate();
}

export function isStartPassed(startAt: Date, now: Date = new Date()): boolean {
  return startAt.getTime() <= now.getTime();
}

export function formatTimeLeft(startAt: Date, now: Date = new Date()): string {
  const diffMs = startAt.getTime() - now.getTime();

  if (diffMs <= 0) {
    return 'СТАРТ УЖЕ БЫЛ!!!';
  }

  const totalMinutes = Math.floor(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  return `${hours}ч, ${minutes}мин`;
}

export function toLocalDate(date: Date, timezone: string): string {
  return DateTime.fromJSDate(date).setZone(timezone).toFormat('yyyy-MM-dd');
}

export function toLocalTime(date: Date, timezone: string): string {
  return DateTime.fromJSDate(date).setZone(timezone).toFormat('H:mm');
}

export function isValidTimezone(timezone: string): boolean {
  return DateTime.now().setZone(timezone).isValid;
}

export function getTimezoneByCoords(lat: number, lon: number): string | null {
  try {
    return tzLookup(lat, lon);
  } catch {
    return null;
  }
}
