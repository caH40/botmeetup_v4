import { Router, type Request } from 'express';
import type { Types } from 'mongoose';
import { z } from 'zod';

import { env } from '../../config/env.js';
import {
  ACTIVITY_TYPES,
  DRAFT_TTL_HOURS,
  type ActivityType,
} from '../../config/constants.js';
import { CommunityModel, type Community } from '../../models/Community.js';
import { DraftModel } from '../../models/Draft.js';
import { PlaceModel } from '../../models/Place.js';
import { VkTargetModel, type VkTarget } from '../../models/VkTarget.js';
import { checkCommunityChannelOwner } from '../../services/communityAccess.js';
import { getCommunityKeys } from '../../services/communityKeys.js';
import { forwardGeocode, reverseGeocode } from '../../services/geocoder.js';
import { checkOpenWeatherKey } from '../../services/openWeather.js';
import { upsertPlace } from '../../services/places.js';
import {
  consumeSharedQuota,
  getSharedQuotaLimits,
  SharedQuotaExceededError,
} from '../../services/sharedQuota.js';
import { refreshDraftMenuById } from '../../bot/rideon.js';
import {
  createVkAuthorizationUrl,
  isVkOAuthConfigured,
} from '../../services/vkOAuth.js';
import {
  disconnectVkTarget,
  setVkSyncEnabled,
} from '../../services/vkTargets.js';
import { getCommunityActivityTypes } from '../../utils/activity.js';
import { isValidCoords } from '../../utils/coords.js';
import { shouldMirrorWeatherPlace } from '../../utils/draftPlaces.js';
import { HttpError, isObjectIdString } from '../../utils/http.js';
import { encryptSecret } from '../../utils/secrets.js';
import {
  getTimezoneByCoords,
  isValidTimezone,
} from '../../utils/time.js';
import type { TelegramWebAppUser } from '../../utils/telegram-init-data.js';
import { parseVkCommunityReference } from '../../utils/vkReference.js';
import { telegramAuth } from '../middleware/telegramAuth.js';

export const miniAppRouter = Router();

miniAppRouter.use(telegramAuth);

type PlaceLike = {
  _id?: unknown;
  name: string;
  description?: string | null;
  text?: string | null;
  coords?: { lat: number; lon: number } | null;
};

type CommunityLean = Community & { _id: Types.ObjectId };
type VkTargetLean = VkTarget & { _id: Types.ObjectId };

function requireTelegramUser(req: Request): TelegramWebAppUser {
  if (!req.telegramUser) {
    throw new HttpError(401, 'Требуется авторизация Telegram');
  }

  return req.telegramUser;
}

function placeDto(place: PlaceLike) {
  const coords = place.coords ?? { lat: 0, lon: 0 };

  return {
    id: String(place._id),
    name: place.name,
    description: place.description ?? null,
    text: place.text ?? null,
    coords: {
      lat: coords.lat,
      lon: coords.lon,
    },
  };
}

function vkSettingsDto(targets: VkTargetLean[]) {
  return {
    configured: isVkOAuthConfigured(),
    targets: targets.map((target) => ({
      id: String(target._id),
      group: {
        id: target.vkGroupId,
        name: target.vkGroupName ?? null,
      },
      enabled: target.enabled,
      needsReconnect: target.needsReconnect,
      lastError: target.lastError ?? null,
    })),
  };
}

async function communitySettingsDto(community: CommunityLean) {
  const keys = getCommunityKeys(community);
  const vkTargets = await VkTargetModel.find({
    communityId: community._id,
  })
    .sort({ createdAt: 1 })
    .lean<VkTargetLean[]>();

  return {
    id: String(community._id),
    title: community.title,
    channelUsername: community.channelUsername ?? null,
    city: community.city
      ? {
          name: community.city.name,
          lat: community.city.lat,
          lon: community.city.lon,
        }
      : null,
    timezone: community.timezone ?? null,
    activityTypes: getCommunityActivityTypes(community),
    keys: {
      yandexMapsApiKey: keys.own.yandexMapsApiKey,
      yandexGeocoderApiKey: keys.own.yandexGeocoderApiKey,
      openWeatherApiKey: keys.own.openWeatherApiKey,
    },
    effectiveKeys: {
      yandexMapsApiKey: Boolean(keys.effective.yandexMapsApiKey),
      yandexGeocoderApiKey: Boolean(keys.effective.yandexGeocoderApiKey),
      openWeatherApiKey: Boolean(keys.effective.openWeatherApiKey),
    },
    keysUpdatedAt: community.keysUpdatedAt
      ? community.keysUpdatedAt.toISOString()
      : null,
    sharedKeysAvailable: Boolean(
      env.YANDEX_MAPS_API_KEY ||
        env.YANDEX_GEOCODER_API_KEY ||
        env.OPENWEATHER_API_KEY
    ),
    sharedLimits: getSharedQuotaLimits(),
    canCreateAnnouncement: keys.canCreateAnnouncement,
    canUseWeather: keys.canUseWeather,
    vk: vkSettingsDto(vkTargets),
  };
}

async function getOwnedCommunity(
  communityId: string,
  userId: number
): Promise<CommunityLean> {
  if (!isObjectIdString(communityId)) {
    throw new HttpError(404, 'Сообщество не найдено');
  }

  const community = await CommunityModel.findOne({
    _id: communityId,
    ownerTelegramId: userId,
    isActive: true,
  }).lean();

  if (!community) {
    throw new HttpError(404, 'Сообщество не найдено');
  }

  const access = await checkCommunityChannelOwner(community, userId);

  if (access === 'not_owner') {
    throw new HttpError(403, 'Нет прав владельца канала');
  }

  if (access === 'error') {
    throw new HttpError(503, 'Не удалось проверить права через Telegram. Попробуйте позже.');
  }

  return community;
}

async function getDraftForUser(draftId: string, userId: number) {
  if (!isObjectIdString(draftId)) {
    throw new HttpError(404, 'Черновик не найден');
  }

  const draft = await DraftModel.findOne({
    _id: draftId,
    telegramUserId: userId,
  }).lean();

  if (!draft) {
    throw new HttpError(404, 'Черновик не найден');
  }

  if (draft.expiresAt.getTime() <= Date.now()) {
    throw new HttpError(404, 'Черновик устарел. Создайте объявление заново.');
  }

  return draft;
}

async function getActiveCommunity(communityId: unknown): Promise<CommunityLean> {
  const community = await CommunityModel.findOne({
    _id: communityId,
    isActive: true,
  }).lean();

  if (!community) {
    throw new HttpError(404, 'Сообщество не найдено');
  }

  return community;
}

miniAppRouter.get('/settings/communities', async (req, res) => {
  const user = requireTelegramUser(req);

  const communities = await CommunityModel.find({
    ownerTelegramId: user.id,
    isActive: true,
  })
    .sort({ createdAt: 1 })
    .lean();

  res.json({
    communities: await Promise.all(
      communities.map((community) => communitySettingsDto(community))
    ),
  });
});

miniAppRouter.get('/settings/community/:id', async (req, res) => {
  const user = requireTelegramUser(req);
  const community = await getOwnedCommunity(String(req.params.id ?? ''), user.id);

  res.json({ community: await communitySettingsDto(community) });
});

const updateCommunitySchema = z
  .object({
    city: z
      .object({
        name: z.string().trim().min(1).max(200),
        lat: z.number().finite(),
        lon: z.number().finite(),
      })
      .optional(),
    timezone: z.string().trim().min(1).max(80).optional(),
    activityTypes: z.array(z.enum(ACTIVITY_TYPES)).min(1).optional(),
  })
  .refine(
    (body) =>
      body.city !== undefined ||
      body.timezone !== undefined ||
      body.activityTypes !== undefined,
    { message: 'Нет изменений' }
  );

miniAppRouter.patch('/settings/community/:id', async (req, res) => {
  const user = requireTelegramUser(req);
  const parsedBody = updateCommunitySchema.safeParse(req.body);

  if (!parsedBody.success) {
    throw new HttpError(400, 'Некорректные данные запроса');
  }

  const communityId = String(req.params.id ?? '');
  await getOwnedCommunity(communityId, user.id);

  const { city, timezone, activityTypes } = parsedBody.data;

  if (city && !isValidCoords(city.lat, city.lon)) {
    throw new HttpError(400, 'Некорректные координаты города');
  }

  const nextTimezone =
    timezone ?? (city ? getTimezoneByCoords(city.lat, city.lon) ?? undefined : undefined);

  if (city && !nextTimezone) {
    throw new HttpError(
      400,
      'Не удалось определить таймзону по координатам. Укажите её вручную.'
    );
  }

  if (nextTimezone && !isValidTimezone(nextTimezone)) {
    throw new HttpError(400, 'Некорректная таймзона');
  }

  const update: {
    city?: { name: string; lat: number; lon: number };
    timezone?: string;
    activityTypes?: ActivityType[];
  } = {};

  if (city) {
    update.city = { name: city.name, lat: city.lat, lon: city.lon };
  }

  if (nextTimezone) {
    update.timezone = nextTimezone;
  }

  if (activityTypes) {
    update.activityTypes = ACTIVITY_TYPES.filter((type) =>
      activityTypes.includes(type)
    );
  }

  const updated = await CommunityModel.findOneAndUpdate(
    { _id: communityId, ownerTelegramId: user.id },
    { $set: update },
    { returnDocument: 'after' }
  ).lean();

  if (!updated) {
    throw new HttpError(404, 'Сообщество не найдено');
  }

  res.json({ community: await communitySettingsDto(updated) });
});

const updateKeysSchema = z
  .object({
    yandexMapsApiKey: z.string().trim().min(1).max(300).optional(),
    yandexGeocoderApiKey: z.string().trim().min(1).max(300).optional(),
    openWeatherApiKey: z.string().trim().min(1).max(300).optional(),
  })
  .refine(
    (body) =>
      body.yandexMapsApiKey !== undefined ||
      body.yandexGeocoderApiKey !== undefined ||
      body.openWeatherApiKey !== undefined,
    { message: 'Нет ключей для сохранения' }
  );

miniAppRouter.put('/settings/community/:id/keys', async (req, res) => {
  const user = requireTelegramUser(req);
  const parsedBody = updateKeysSchema.safeParse(req.body);

  if (!parsedBody.success) {
    throw new HttpError(400, 'Некорректные данные запроса');
  }

  const communityId = String(req.params.id ?? '');
  const community = await getOwnedCommunity(communityId, user.id);
  const body = parsedBody.data;

  if (body.yandexGeocoderApiKey) {
    try {
      const results = await forwardGeocode(body.yandexGeocoderApiKey, 'Москва', 1);

      if (!results.length) {
        throw new Error('Ключ API Геокодера не прошёл проверку');
      }
    } catch (error) {
      throw new HttpError(
        400,
        error instanceof Error ? error.message : 'Ключ API Геокодера не прошёл проверку'
      );
    }
  }

  if (body.openWeatherApiKey) {
    try {
      await checkOpenWeatherKey(
        body.openWeatherApiKey,
        community.city
          ? { lat: community.city.lat, lon: community.city.lon }
          : undefined
      );
    } catch (error) {
      throw new HttpError(
        400,
        error instanceof Error
          ? error.message
          : 'Ключ OpenWeatherMap не прошёл проверку'
      );
    }
  }

  const update: Record<string, string | Date> = {
    keysUpdatedAt: new Date(),
  };

  if (body.yandexMapsApiKey !== undefined) {
    update['keys.yandexMapsApiKey'] = body.yandexMapsApiKey;
  }

  if (body.yandexGeocoderApiKey !== undefined) {
    update['keys.yandexGeocoderApiKeyEnc'] = encryptSecret(
      body.yandexGeocoderApiKey,
      env.KEYS_ENCRYPTION_SECRET
    );
  }

  if (body.openWeatherApiKey !== undefined) {
    update['keys.openWeatherApiKeyEnc'] = encryptSecret(
      body.openWeatherApiKey,
      env.KEYS_ENCRYPTION_SECRET
    );
  }

  const updated = await CommunityModel.findOneAndUpdate(
    { _id: communityId, ownerTelegramId: user.id },
    { $set: update },
    { returnDocument: 'after' }
  ).lean();

  if (!updated) {
    throw new HttpError(404, 'Сообщество не найдено');
  }

  res.json({ community: await communitySettingsDto(updated) });
});

const vkConnectSchema = z.object({
  group: z.string().trim().min(1).max(300),
});

miniAppRouter.post('/settings/community/:id/vk/connect', async (req, res) => {
  const user = requireTelegramUser(req);
  const parsedBody = vkConnectSchema.safeParse(req.body);

  if (!parsedBody.success) {
    throw new HttpError(400, 'Укажите ссылку или ID VK-сообщества');
  }

  const community = await getOwnedCommunity(String(req.params.id ?? ''), user.id);

  if (!isVkOAuthConfigured()) {
    throw new HttpError(
      503,
      'VK-интеграция не настроена. Добавьте параметры приложения VK ID на сервере.'
    );
  }

  const vkCommunityRef = parseVkCommunityReference(parsedBody.data.group);

  if (!vkCommunityRef) {
    throw new HttpError(400, 'Не удалось распознать ссылку или ID сообщества VK');
  }

  const authUrl = await createVkAuthorizationUrl({
    communityId: community._id,
    telegramUserId: user.id,
    vkCommunityRef,
  });

  res.json({ authUrl });
});

const updateVkSchema = z.object({
  enabled: z.boolean(),
});

miniAppRouter.patch('/settings/community/:id/vk/:targetId', async (req, res) => {
  const user = requireTelegramUser(req);
  const parsedBody = updateVkSchema.safeParse(req.body);

  if (!parsedBody.success) {
    throw new HttpError(400, 'Некорректные данные запроса');
  }

  const community = await getOwnedCommunity(String(req.params.id ?? ''), user.id);
  const targetId = String(req.params.targetId ?? '');

  if (!isObjectIdString(targetId)) {
    throw new HttpError(404, 'VK-сообщество не найдено');
  }

  const target = await VkTargetModel.findOne({
    _id: targetId,
    communityId: community._id,
  }).lean<VkTargetLean>();

  if (!target) {
    throw new HttpError(404, 'VK-сообщество не найдено');
  }

  if (parsedBody.data.enabled && target.needsReconnect) {
    throw new HttpError(409, 'Требуется переподключить VK');
  }

  await setVkSyncEnabled(targetId, community._id, parsedBody.data.enabled);
  res.json({ community: await communitySettingsDto(community) });
});

miniAppRouter.delete('/settings/community/:id/vk/:targetId', async (req, res) => {
  const user = requireTelegramUser(req);
  const community = await getOwnedCommunity(String(req.params.id ?? ''), user.id);
  const targetId = String(req.params.targetId ?? '');

  if (!isObjectIdString(targetId)) {
    throw new HttpError(404, 'VK-сообщество не найдено');
  }

  const target = await disconnectVkTarget(targetId, community._id);

  if (!target) {
    throw new HttpError(404, 'VK-сообщество не найдено');
  }

  res.json({ community: await communitySettingsDto(community) });
});

const citiesQuerySchema = z.object({
  q: z.string().trim().min(2).max(120),
  communityId: z.string().min(1),
});

miniAppRouter.get('/cities', async (req, res) => {
  const user = requireTelegramUser(req);
  const parsedQuery = citiesQuerySchema.safeParse(req.query);

  if (!parsedQuery.success) {
    throw new HttpError(400, 'Укажите запрос и сообщество');
  }

  const { q, communityId } = parsedQuery.data;
  const community = await getOwnedCommunity(communityId, user.id);
  const keys = getCommunityKeys(community);

  if (!keys.effective.yandexGeocoderApiKey) {
    throw new HttpError(
      409,
      'Не задан ключ API Геокодера. Добавьте его в настройках сообщества.'
    );
  }

  let results;

  try {
    results = await forwardGeocode(
      keys.effective.yandexGeocoderApiKey,
      q,
      5,
      !keys.own.yandexGeocoderApiKey
    );
  } catch (error) {
    throw new HttpError(
      error instanceof SharedQuotaExceededError ? 429 : 502,
      error instanceof Error ? error.message : 'Не удалось выполнить поиск города'
    );
  }

  res.json({
    results: results.map(({ name, description, text, lat, lon, timezone }) => ({
      name,
      description,
      text,
      coords: { lat, lon },
      timezone,
    })),
  });
});

const mapSessionQuerySchema = z.object({
  draftId: z.string().min(1),
  entity: z.enum(['start', 'weather']),
});

miniAppRouter.get('/map/session', async (req, res) => {
  const user = requireTelegramUser(req);
  const parsedQuery = mapSessionQuerySchema.safeParse(req.query);

  if (!parsedQuery.success) {
    throw new HttpError(400, 'Некорректные параметры карты');
  }

  const { draftId, entity } = parsedQuery.data;
  const draft = await getDraftForUser(draftId, user.id);
  const community = await getActiveCommunity(draft.communityId);
  const keys = getCommunityKeys(community);

  if (!community.city || !community.timezone) {
    throw new HttpError(409, 'В настройках сообщества не указан город.');
  }

  if (!keys.effective.yandexMapsApiKey) {
    throw new HttpError(
      409,
      'Не задан ключ JavaScript API. Владельцу нужно добавить ключи в настройках сообщества.'
    );
  }

  if (!keys.effective.yandexGeocoderApiKey) {
    throw new HttpError(
      409,
      'Не задан ключ API Геокодера. Владельцу нужно добавить ключи в настройках сообщества.'
    );
  }

  if (!keys.own.yandexMapsApiKey) {
    try {
      await consumeSharedQuota('maps');
    } catch (error) {
      if (error instanceof SharedQuotaExceededError) {
        throw new HttpError(429, error.message);
      }

      throw error;
    }
  }

  const placeId = entity === 'start' ? draft.startPlaceId : draft.weatherPlaceId;
  const place = placeId ? await PlaceModel.findById(placeId).lean() : null;

  res.json({
    draftId: String(draft._id),
    entity,
    community: {
      id: String(community._id),
      title: community.title,
      city: community.city,
      timezone: community.timezone,
    },
    yandexMapsApiKey: keys.effective.yandexMapsApiKey,
    selected: place ? placeDto(place) : null,
  });
});

const reverseGeocodeSchema = z.object({
  draftId: z.string().min(1),
  lat: z.number().finite(),
  lon: z.number().finite(),
});

miniAppRouter.post('/geocode/reverse', async (req, res) => {
  const user = requireTelegramUser(req);
  const parsedBody = reverseGeocodeSchema.safeParse(req.body);

  if (
    !parsedBody.success ||
    !isValidCoords(parsedBody.data.lat, parsedBody.data.lon)
  ) {
    throw new HttpError(400, 'Некорректные координаты');
  }

  const { draftId, lat, lon } = parsedBody.data;
  const draft = await getDraftForUser(draftId, user.id);
  const community = await getActiveCommunity(draft.communityId);
  const keys = getCommunityKeys(community);

  if (!keys.effective.yandexGeocoderApiKey) {
    throw new HttpError(409, 'Не задан ключ API Геокодера');
  }

  let result;

  try {
    result = await reverseGeocode(
      keys.effective.yandexGeocoderApiKey,
      lat,
      lon,
      !keys.own.yandexGeocoderApiKey
    );
  } catch (error) {
    throw new HttpError(
      error instanceof SharedQuotaExceededError ? 429 : 502,
      error instanceof Error ? error.message : 'Не удалось определить адрес'
    );
  }

  if (!result) {
    throw new HttpError(404, 'Адрес не найден. Попробуйте выбрать другую точку.');
  }

  res.json({
    place: {
      name: result.name,
      description: result.description,
      text: result.text,
      coords: { lat: result.lat, lon: result.lon },
    },
  });
});

const placeSchema = z.object({
  draftId: z.string().min(1),
  entity: z.enum(['start', 'weather']),
  lat: z.number().finite(),
  lon: z.number().finite(),
});

miniAppRouter.post('/draft/place', async (req, res) => {
  const user = requireTelegramUser(req);
  const parsedBody = placeSchema.safeParse(req.body);

  if (
    !parsedBody.success ||
    !isValidCoords(parsedBody.data.lat, parsedBody.data.lon)
  ) {
    throw new HttpError(400, 'Некорректные координаты');
  }

  const { draftId, entity, lat, lon } = parsedBody.data;
  const draft = await getDraftForUser(draftId, user.id);
  const community = await getActiveCommunity(draft.communityId);
  const keys = getCommunityKeys(community);

  if (!keys.effective.yandexGeocoderApiKey) {
    throw new HttpError(409, 'Не задан ключ API Геокодера');
  }

  let result;

  try {
    result = await reverseGeocode(
      keys.effective.yandexGeocoderApiKey,
      lat,
      lon,
      !keys.own.yandexGeocoderApiKey
    );
  } catch (error) {
    throw new HttpError(
      error instanceof SharedQuotaExceededError ? 429 : 502,
      error instanceof Error ? error.message : 'Не удалось определить адрес'
    );
  }

  const place = await upsertPlace({
    name: result?.name ?? 'Точка на карте',
    description: result?.description ?? null,
    text: result?.text ?? `${lat.toFixed(6)}, ${lon.toFixed(6)}`,
    lat,
    lon,
    createdByTelegramId: user.id,
  });

  const placeFields =
    entity === 'start'
      ? {
          startPlaceId: place._id,
          ...(shouldMirrorWeatherPlace(entity, draft)
            ? { weatherPlaceId: place._id }
            : {}),
        }
      : { weatherPlaceId: place._id };

  await DraftModel.updateOne(
    { _id: draft._id },
    {
      $set: {
        ...placeFields,
        expiresAt: new Date(Date.now() + DRAFT_TTL_HOURS * 60 * 60 * 1000),
      },
    }
  );

  await refreshDraftMenuById(draft._id).catch(() => undefined);

  res.json({ place: placeDto(place) });
});
