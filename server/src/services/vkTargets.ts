import type { Types } from 'mongoose';

import { env } from '../config/env.js';
import { VkPublicationModel } from '../models/VkPublication.js';
import { VkSyncJobModel } from '../models/VkSyncJob.js';
import { VkTargetModel, type VkTarget } from '../models/VkTarget.js';
import { decryptSecret, encryptSecret } from '../utils/secrets.js';
import { notifyVkRepostError } from './repostErrorNotifications.js';
import {
  isVkOAuthRetryableError,
  refreshVkOAuthToken,
  vkTokenExpiresAt,
  type VkOAuthTokenResponse,
} from './vkOAuth.js';
import { describeVkOAuthError } from './vkOAuthError.js';

export type VkTargetLean = VkTarget & { _id: Types.ObjectId };

export class VkReauthRequiredError extends Error {
  constructor(message = 'Требуется переподключить VK') {
    super(message);
    this.name = 'VkReauthRequiredError';
  }
}

export async function markVkTargetNeedsReconnect(
  targetId: Types.ObjectId,
  message: string
): Promise<void> {
  const target = await VkTargetModel.findOneAndUpdate(
    { _id: targetId },
    { $set: { needsReconnect: true, lastError: message.slice(0, 500) } },
    { returnDocument: 'after' }
  )
    .select('_id')
    .lean();

  if (target) {
    await notifyVkRepostError(target._id, message);
  }
}

export async function getVkAccessToken(target: VkTargetLean): Promise<string> {
  const expiresAt = target.tokenExpiresAt?.getTime();
  const shouldRefresh =
    typeof expiresAt === 'number' && expiresAt - Date.now() <= 5 * 60_000;

  if (!shouldRefresh) {
    return decryptSecret(target.accessTokenEnc, env.KEYS_ENCRYPTION_SECRET);
  }

  if (!target.refreshTokenEnc) {
    await markVkTargetNeedsReconnect(
      target._id,
      'Срок действия токена VK истёк. Подключите VK заново.'
    );
    throw new VkReauthRequiredError();
  }

  try {
    const token = await refreshVkOAuthToken({
      refreshToken: decryptSecret(
        target.refreshTokenEnc,
        env.KEYS_ENCRYPTION_SECRET
      ),
      deviceId: target.deviceId,
    });
    const update: Record<string, string | Date | boolean | null> = {
      accessTokenEnc: encryptSecret(
        token.access_token,
        env.KEYS_ENCRYPTION_SECRET
      ),
      tokenExpiresAt:
        token.expires_in === undefined
          ? (target.tokenExpiresAt ?? null)
          : vkTokenExpiresAt(token.expires_in),
      lastError: null,
      needsReconnect: false,
    };

    if (token.refresh_token) {
      update.refreshTokenEnc = encryptSecret(
        token.refresh_token,
        env.KEYS_ENCRYPTION_SECRET
      );
    }

    if (token.scope) {
      update.scope = token.scope;
    }

    await VkTargetModel.updateOne({ _id: target._id }, { $set: update });

    return token.access_token;
  } catch (error) {
    console.error(
      'Не удалось обновить токен VK:',
      describeVkOAuthError(error)
    );

    if (isVkOAuthRetryableError(error)) {
      throw error;
    }

    await markVkTargetNeedsReconnect(
      target._id,
      'Не удалось обновить токен VK. Подключите VK заново.'
    );
    throw new VkReauthRequiredError();
  }
}

export async function saveVkConnection(args: {
  communityId: Types.ObjectId | string;
  groupId: number;
  groupName?: string | null;
  vkUserId: number;
  token: VkOAuthTokenResponse;
  deviceId: string;
}): Promise<VkTargetLean> {
  const existing = await VkTargetModel.findOne({
    communityId: args.communityId,
    vkGroupId: args.groupId,
  }).lean<VkTargetLean>();
  const update = {
    vkGroupId: args.groupId,
    vkGroupName: args.groupName ?? null,
    vkUserId: args.vkUserId,
    accessTokenEnc: encryptSecret(
      args.token.access_token,
      env.KEYS_ENCRYPTION_SECRET
    ),
    refreshTokenEnc: args.token.refresh_token
      ? encryptSecret(args.token.refresh_token, env.KEYS_ENCRYPTION_SECRET)
      : null,
    deviceId: args.deviceId,
    tokenExpiresAt: vkTokenExpiresAt(args.token.expires_in),
    scope: args.token.scope ?? env.VK_OAUTH_SCOPE,
    enabled: true,
    needsReconnect: false,
    lastError: null,
    lastNotifiedError: null,
    connectedAt: new Date(),
  };

  const target = await VkTargetModel.findOneAndUpdate(
    { communityId: args.communityId, vkGroupId: args.groupId },
    { $set: update },
    { upsert: true, returnDocument: 'after' }
  ).lean<VkTargetLean>();

  if (!target) {
    throw new Error('Не удалось сохранить подключение VK');
  }

  if (existing) {
    await VkSyncJobModel.updateMany(
      { targetId: target._id, status: { $in: ['pending', 'error'] } },
      {
        $set: {
          status: 'pending',
          attempts: 0,
          nextAttemptAt: new Date(),
          lastError: null,
        },
      }
    );
  }

  return target;
}

export async function setVkSyncEnabled(
  targetId: Types.ObjectId | string,
  communityId: Types.ObjectId | string,
  enabled: boolean
): Promise<VkTargetLean | null> {
  const target = await VkTargetModel.findOneAndUpdate(
    { _id: targetId, communityId },
    { $set: { enabled } },
    { returnDocument: 'after' }
  ).lean<VkTargetLean>();

  if (target && enabled) {
    await VkSyncJobModel.updateMany(
      { targetId: target._id, status: 'pending' },
      { $set: { nextAttemptAt: new Date() } }
    );
  }

  return target;
}

export async function disconnectVkTarget(
  targetId: string,
  communityId: Types.ObjectId | string
): Promise<VkTargetLean | null> {
  const target = await VkTargetModel.findOneAndDelete({
    _id: targetId,
    communityId,
  }).lean<VkTargetLean>();

  if (!target) {
    return null;
  }

  await Promise.all([
    VkPublicationModel.deleteMany({ targetId: target._id }),
    VkSyncJobModel.deleteMany({ targetId: target._id }),
  ]);

  return target;
}
