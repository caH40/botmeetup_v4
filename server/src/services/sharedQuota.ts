import { DateTime } from 'luxon';

import { env } from '../config/env.js';
import { ApiUsageModel } from '../models/ApiUsage.js';

export const SHARED_QUOTA_SERVICES = [
  'openweather',
  'geocoder',
  'maps',
] as const;

export type SharedQuotaService = (typeof SHARED_QUOTA_SERVICES)[number];

export class SharedQuotaExceededError extends Error {
  readonly service: SharedQuotaService;

  constructor(service: SharedQuotaService) {
    super(
      'Общий суточный лимит на сегодня исчерпан. Добавьте свои ключи в настройках сообщества или попробуйте завтра.'
    );
    this.name = 'SharedQuotaExceededError';
    this.service = service;
  }
}

export function getSharedQuotaLimits() {
  return {
    openWeather: env.SHARED_OWM_DAILY_LIMIT,
    geocoder: env.SHARED_GEOCODER_DAILY_LIMIT,
    maps: env.SHARED_MAPS_DAILY_LIMIT,
  };
}

export function getSharedQuotaDay(now: Date = new Date()): string {
  return (
    DateTime.fromJSDate(now).setZone('Europe/Moscow').toISODate() ??
    now.toISOString().slice(0, 10)
  );
}

function limitFor(service: SharedQuotaService): number {
  const limits = getSharedQuotaLimits();

  return service === 'openweather'
    ? limits.openWeather
    : service === 'geocoder'
      ? limits.geocoder
      : limits.maps;
}

let quotaLock: Promise<void> = Promise.resolve();

function withQuotaLock<T>(operation: () => Promise<T>): Promise<T> {
  const result = quotaLock.then(operation, operation);
  quotaLock = result.then(
    () => undefined,
    () => undefined
  );

  return result;
}

export async function consumeSharedQuota(
  service: SharedQuotaService,
  now: Date = new Date()
): Promise<void> {
  const day = getSharedQuotaDay(now);
  const limit = limitFor(service);

  await withQuotaLock(async () => {
    const usage = await ApiUsageModel.findOne({ service, day }).lean();

    if ((usage?.count ?? 0) >= limit) {
      throw new SharedQuotaExceededError(service);
    }

    await ApiUsageModel.updateOne(
      { service, day },
      { $inc: { count: 1 } },
      { upsert: true }
    );
  });
}
