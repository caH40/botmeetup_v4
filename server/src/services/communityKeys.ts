import { env } from '../config/env.js';
import type { Community } from '../models/Community.js';
import { decryptSecret } from '../utils/secrets.js';

const DAY_MS = 86_400_000;

function normalized(value?: string | null): string | null {
  const trimmed = value?.trim();

  return trimmed ? trimmed : null;
}

function decryptOrNull(value?: string | null): string | null {
  if (!value) {
    return null;
  }

  try {
    return decryptSecret(value, env.KEYS_ENCRYPTION_SECRET);
  } catch {
    return null;
  }
}

export type CommunityKeysInfo = {
  effective: {
    yandexMapsApiKey: string | null;
    yandexGeocoderApiKey: string | null;
    openWeatherApiKey: string | null;
  };
  own: {
    yandexMapsApiKey: boolean;
    yandexGeocoderApiKey: boolean;
    openWeatherApiKey: boolean;
  };
  fallback: {
    active: boolean;
    daysLeft: number;
    expiresAt: Date;
  };
  canCreateAnnouncement: boolean;
  canUseWeather: boolean;
};

/**
 * Свои ключи сообщества имеют приоритет. Пока не истёк grace-период,
 * недостающие ключи берутся из .env; после — только свои.
 */
export function getCommunityKeys(
  community: Community,
  now: Date = new Date()
): CommunityKeysInfo {
  const createdAt = community.createdAt ?? now;
  const expiresAt = new Date(
    createdAt.getTime() + env.GLOBAL_KEYS_GRACE_DAYS * DAY_MS
  );
  const fallbackActive = now.getTime() < expiresAt.getTime();
  const daysLeft = fallbackActive
    ? Math.max(0, Math.ceil((expiresAt.getTime() - now.getTime()) / DAY_MS))
    : 0;

  const ownYandexMapsApiKey = normalized(community.keys?.yandexMapsApiKey);
  const ownYandexGeocoderApiKey = decryptOrNull(community.keys?.yandexGeocoderApiKeyEnc);
  const ownOpenWeatherApiKey = decryptOrNull(community.keys?.openWeatherApiKeyEnc);

  const effectiveYandexMapsApiKey =
    ownYandexMapsApiKey ?? (fallbackActive ? normalized(env.YANDEX_MAPS_API_KEY) : null);
  const effectiveYandexGeocoderApiKey =
    ownYandexGeocoderApiKey ??
    (fallbackActive ? normalized(env.YANDEX_GEOCODER_API_KEY) : null);
  const effectiveOpenWeatherApiKey =
    ownOpenWeatherApiKey ?? (fallbackActive ? normalized(env.OPENWEATHER_API_KEY) : null);

  const isActive = community.isActive !== false;
  const hasCityAndTimezone = Boolean(community.city && community.timezone);

  return {
    effective: {
      yandexMapsApiKey: effectiveYandexMapsApiKey,
      yandexGeocoderApiKey: effectiveYandexGeocoderApiKey,
      openWeatherApiKey: effectiveOpenWeatherApiKey,
    },
    own: {
      yandexMapsApiKey: Boolean(ownYandexMapsApiKey),
      yandexGeocoderApiKey: Boolean(ownYandexGeocoderApiKey),
      openWeatherApiKey: Boolean(ownOpenWeatherApiKey),
    },
    fallback: {
      active: fallbackActive,
      daysLeft,
      expiresAt,
    },
    canCreateAnnouncement: Boolean(
      isActive &&
        hasCityAndTimezone &&
        effectiveYandexMapsApiKey &&
        effectiveYandexGeocoderApiKey
    ),
    canUseWeather: Boolean(isActive && effectiveOpenWeatherApiKey),
  };
}
