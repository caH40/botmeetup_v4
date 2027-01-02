import type { Types } from 'mongoose';

import { bot } from '../bot/instance.js';
import { CommunityModel } from '../models/Community.js';
import { TelegramTargetModel } from '../models/TelegramTarget.js';
import { VkTargetModel } from '../models/VkTarget.js';
import { describeTelegramError } from '../utils/telegramError.js';
import { buildPublicUrl } from '../utils/url.js';

const MAX_ERROR_LENGTH = 500;

type NotificationTarget = {
  provider: 'VK' | 'Telegram';
  name: string;
  ownerTelegramId: number;
  communityTitle: string;
  communityId: Types.ObjectId;
};

function normalizeError(message: string): string {
  return message.trim().slice(0, MAX_ERROR_LENGTH);
}

async function sendRepostErrorNotification(
  target: NotificationTarget,
  message: string
): Promise<void> {
  const url = buildPublicUrl('/mini-app/reposts', {
    community: String(target.communityId),
  });
  const text = [
    `⚠️ Не удалось синхронизировать репост в ${target.provider} «${target.name}» сообщества «${target.communityTitle}».`,
    '',
    message,
    '',
    'Откройте раздел репостов, чтобы проверить подключение.',
  ].join('\n');

  await bot.telegram.sendMessage(target.ownerTelegramId, text, {
    reply_markup: {
      inline_keyboard: [
        [
          {
            text: 'Открыть репосты',
            web_app: { url },
          },
        ],
      ],
    },
  });
}

export async function notifyVkRepostError(
  targetId: Types.ObjectId | string,
  rawMessage: string
): Promise<void> {
  const message = normalizeError(rawMessage);

  if (!message) {
    return;
  }

  try {
    const target = await VkTargetModel.findById(targetId)
      .select(
        'communityId vkGroupName vkGroupId enabled lastNotifiedError'
      )
      .lean();

    if (
      !target ||
      !target.enabled ||
      target.lastNotifiedError === message
    ) {
      return;
    }

    const community = await CommunityModel.findById(target.communityId)
      .select('ownerTelegramId title repostErrorNotifications')
      .lean();

    if (!community || community.repostErrorNotifications !== true) {
      return;
    }

    await sendRepostErrorNotification(
      {
        provider: 'VK',
        name: target.vkGroupName ?? `ID ${target.vkGroupId}`,
        ownerTelegramId: community.ownerTelegramId,
        communityTitle: community.title,
        communityId: target.communityId,
      },
      message
    );

    await VkTargetModel.updateOne(
      { _id: target._id },
      { $set: { lastNotifiedError: message } }
    );
  } catch (error) {
    console.error(
      'Не удалось отправить уведомление об ошибке VK-репоста:',
      describeTelegramError(error)
    );
  }
}

export async function notifyTelegramRepostError(
  targetId: Types.ObjectId | string,
  rawMessage: string
): Promise<void> {
  const message = normalizeError(rawMessage);

  if (!message) {
    return;
  }

  try {
    const target = await TelegramTargetModel.findById(targetId)
      .select('communityId title enabled lastNotifiedError')
      .lean();

    if (
      !target ||
      !target.enabled ||
      target.lastNotifiedError === message
    ) {
      return;
    }

    const community = await CommunityModel.findById(target.communityId)
      .select('ownerTelegramId title repostErrorNotifications')
      .lean();

    if (!community || community.repostErrorNotifications !== true) {
      return;
    }

    await sendRepostErrorNotification(
      {
        provider: 'Telegram',
        name: target.title,
        ownerTelegramId: community.ownerTelegramId,
        communityTitle: community.title,
        communityId: target.communityId,
      },
      message
    );

    await TelegramTargetModel.updateOne(
      { _id: target._id },
      { $set: { lastNotifiedError: message } }
    );
  } catch (error) {
    console.error(
      'Не удалось отправить уведомление об ошибке Telegram-репоста:',
      describeTelegramError(error)
    );
  }
}
