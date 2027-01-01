import type { Request } from 'express';
import type { Types } from 'mongoose';

import { CommunityModel, type Community } from '../../models/Community.js';
import { checkCommunityChannelOwner } from '../../services/communityAccess.js';
import { HttpError, isObjectIdString } from '../../utils/http.js';
import type { TelegramWebAppUser } from '../../utils/telegram-init-data.js';

export type CommunityLean = Community & { _id: Types.ObjectId };

export function requireTelegramUser(req: Request): TelegramWebAppUser {
  if (!req.telegramUser) {
    throw new HttpError(401, 'Требуется авторизация Telegram');
  }

  return req.telegramUser;
}

export async function getOwnedCommunity(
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
