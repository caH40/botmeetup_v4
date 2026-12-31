import { env } from '../config/env.js';
import type { Community } from '../models/Community.js';
import { decryptSecret } from '../utils/secrets.js';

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
  canCreateAnnouncement: boolean;
  canUseWeather: boolean;
};

/**
 * Свои ключи сообщества имеют приоритет; недостающие берутся из общего .env.
 * Использование общих ключей ограничено суточными квотами в sharedQuota.
 */
export function getCommunityKeys(community: Community): CommunityKeysInfo {
  const ownYandexMapsApiKey = normalized(community.keys?.yandexMapsApiKey);
  const ownYandexGeocoderApiKey = decryptOrNull(community.keys?.yandexGeocoderApiKeyEnc);
  const ownOpenWeatherApiKey = decryptOrNull(community.keys?.openWeatherApiKeyEnc);

  const effectiveYandexMapsApiKey =
    ownYandexMapsApiKey ?? normalized(env.YANDEX_MAPS_API_KEY);
  const effectiveYandexGeocoderApiKey =
    ownYandexGeocoderApiKey ??
    normalized(env.YANDEX_GEOCODER_API_KEY);
  const effectiveOpenWeatherApiKey =
    ownOpenWeatherApiKey ?? normalized(env.OPENWEATHER_API_KEY);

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
    canCreateAnnouncement: Boolean(
      isActive &&
        hasCityAndTimezone &&
        effectiveYandexMapsApiKey &&
        effectiveYandexGeocoderApiKey
    ),
    canUseWeather: Boolean(isActive && effectiveOpenWeatherApiKey),
  };
}
