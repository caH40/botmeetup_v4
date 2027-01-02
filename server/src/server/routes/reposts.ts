import { Router } from 'express';
import type { Types } from 'mongoose';
import { z } from 'zod';

import { CommunityModel } from '../../models/Community.js';
import { TelegramTargetModel } from '../../models/TelegramTarget.js';
import { VkTargetModel, type VkTarget } from '../../models/VkTarget.js';
import { repostCommunityDto } from '../../services/repostDestinations.js';
import {
  notifyTelegramRepostError,
  notifyVkRepostError,
} from '../../services/repostErrorNotifications.js';
import {
  disconnectTelegramTarget,
  requestTelegramTargetConnect,
  setTelegramTargetEnabled,
} from '../../services/telegramTargets.js';
import {
  createVkAuthorizationUrl,
  isVkOAuthConfigured,
} from '../../services/vkOAuth.js';
import {
  disconnectVkTarget,
  setVkSyncEnabled,
} from '../../services/vkTargets.js';
import { HttpError, isObjectIdString } from '../../utils/http.js';
import { parseVkCommunityReference } from '../../utils/vkReference.js';
import { telegramAuth } from '../middleware/telegramAuth.js';
import {
  getOwnedCommunity,
  requireTelegramUser,
  type CommunityLean,
} from './routeHelpers.js';

export const repostsRouter = Router();

repostsRouter.use(telegramAuth);

type VkTargetLean = VkTarget & { _id: Types.ObjectId };

repostsRouter.get('/communities', async (req, res) => {
  const user = requireTelegramUser(req);
  const communities = await CommunityModel.find({
    ownerTelegramId: user.id,
    isActive: true,
  })
    .sort({ createdAt: 1 })
    .lean<CommunityLean[]>();

  res.json({
    communities: await Promise.all(communities.map(repostCommunityDto)),
  });
});

repostsRouter.get('/community/:id', async (req, res) => {
  const user = requireTelegramUser(req);
  const community = await getOwnedCommunity(String(req.params.id ?? ''), user.id);

  res.json({ community: await repostCommunityDto(community) });
});

const repostErrorNotificationsSchema = z.object({
  enabled: z.boolean(),
});

repostsRouter.patch(
  '/community/:id/error-notifications',
  async (req, res) => {
    const user = requireTelegramUser(req);
    const parsedBody = repostErrorNotificationsSchema.safeParse(req.body);

    if (!parsedBody.success) {
      throw new HttpError(400, 'Некорректные данные запроса');
    }

    const community = await getOwnedCommunity(
      String(req.params.id ?? ''),
      user.id
    );
    const enabled = parsedBody.data.enabled;

    await CommunityModel.updateOne(
      { _id: community._id, ownerTelegramId: user.id },
      { $set: { repostErrorNotifications: enabled } }
    );
    community.repostErrorNotifications = enabled;

    if (enabled) {
      const [vkTargets, telegramTargets] = await Promise.all([
        VkTargetModel.find({
          communityId: community._id,
          enabled: true,
          lastError: { $ne: null },
        })
          .select('_id lastError')
          .lean(),
        TelegramTargetModel.find({
          communityId: community._id,
          enabled: true,
          lastError: { $ne: null },
        })
          .select('_id lastError')
          .lean(),
      ]);

      for (const target of vkTargets) {
        if (target.lastError) {
          await notifyVkRepostError(target._id, target.lastError);
        }
      }

      for (const target of telegramTargets) {
        if (target.lastError) {
          await notifyTelegramRepostError(target._id, target.lastError);
        }
      }
    }

    res.json({ community: await repostCommunityDto(community) });
  }
);

const vkConnectSchema = z.object({
  group: z.string().trim().min(1).max(300),
});

repostsRouter.post('/community/:id/vk/connect', async (req, res) => {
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

const telegramConnectSchema = z.object({
  kind: z.enum(['channel', 'group']),
});

repostsRouter.post('/community/:id/telegram/connect', async (req, res) => {
  const user = requireTelegramUser(req);
  const parsedBody = telegramConnectSchema.safeParse(req.body);

  if (!parsedBody.success) {
    throw new HttpError(400, 'Некорректный тип Telegram-чата');
  }

  const community = await getOwnedCommunity(String(req.params.id ?? ''), user.id);

  try {
    await requestTelegramTargetConnect({
      communityId: community._id,
      communityTitle: community.title,
      telegramUserId: user.id,
      kind: parsedBody.data.kind,
    });
  } catch (error) {
    console.error(
      'Не удалось запросить выбор Telegram-чата:',
      error instanceof Error ? error.message : 'unknown'
    );
    throw new HttpError(
      502,
      'Не удалось отправить сообщение в чат с ботом. Попробуйте позже.'
    );
  }

  res.json({ ok: true });
});

const updateDestinationSchema = z.object({
  enabled: z.boolean(),
});

repostsRouter.patch(
  '/community/:id/destinations/:targetId',
  async (req, res) => {
    const user = requireTelegramUser(req);
    const parsedBody = updateDestinationSchema.safeParse(req.body);

    if (!parsedBody.success) {
      throw new HttpError(400, 'Некорректные данные запроса');
    }

    const community = await getOwnedCommunity(
      String(req.params.id ?? ''),
      user.id
    );
    const targetId = String(req.params.targetId ?? '');

    if (!isObjectIdString(targetId)) {
      throw new HttpError(404, 'Направление репоста не найдено');
    }

    const vkTarget = await VkTargetModel.findOne({
      _id: targetId,
      communityId: community._id,
    }).lean<VkTargetLean>();

    if (vkTarget) {
      if (parsedBody.data.enabled && vkTarget.needsReconnect) {
        throw new HttpError(409, 'Требуется переподключить VK');
      }

      await setVkSyncEnabled(targetId, community._id, parsedBody.data.enabled);
      res.json({ community: await repostCommunityDto(community) });
      return;
    }

    const telegramTarget = await TelegramTargetModel.findOne({
      _id: targetId,
      communityId: community._id,
    }).lean();

    if (!telegramTarget) {
      throw new HttpError(404, 'Направление репоста не найдено');
    }

    await setTelegramTargetEnabled(
      targetId,
      community._id,
      parsedBody.data.enabled
    );
    res.json({ community: await repostCommunityDto(community) });
  }
);

repostsRouter.delete(
  '/community/:id/destinations/:targetId',
  async (req, res) => {
    const user = requireTelegramUser(req);
    const community = await getOwnedCommunity(
      String(req.params.id ?? ''),
      user.id
    );
    const targetId = String(req.params.targetId ?? '');

    if (!isObjectIdString(targetId)) {
      throw new HttpError(404, 'Направление репоста не найдено');
    }

    const vkTarget = await disconnectVkTarget(targetId, community._id);

    if (!vkTarget) {
      const telegramTarget = await disconnectTelegramTarget(
        targetId,
        community._id
      );

      if (!telegramTarget) {
        throw new HttpError(404, 'Направление репоста не найдено');
      }
    }

    res.json({ community: await repostCommunityDto(community) });
  }
);
