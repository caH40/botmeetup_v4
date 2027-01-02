import { randomInt } from 'node:crypto';
import type { Types } from 'mongoose';

import { bot } from '../bot/instance.js';
import { getDictionary } from '../i18n/index.js';
import { TelegramPublicationModel } from '../models/TelegramPublication.js';
import { TelegramRepostJobModel } from '../models/TelegramRepostJob.js';
import {
  TelegramTargetModel,
  type TelegramTarget,
} from '../models/TelegramTarget.js';
import { setPendingAction } from './users.js';

const dictionary = getDictionary();

export type TelegramTargetKind = 'channel' | 'group';
export type TelegramTargetLean = TelegramTarget & { _id: Types.ObjectId };
export type TelegramTargetPending = {
  communityId: string;
  kind: TelegramTargetKind;
  requestId: number;
};

export function parseTelegramTargetPendingAction(
  value: string | null | undefined
): TelegramTargetPending | null {
  if (!value?.startsWith('repost_telegram:')) {
    return null;
  }

  const [, communityId, kind, requestId] = value.split(':');

  if (
    !communityId ||
    !/^[a-f\d]{24}$/i.test(communityId) ||
    (kind !== 'channel' && kind !== 'group') ||
    !requestId ||
    !/^\d+$/.test(requestId)
  ) {
    return null;
  }

  return {
    communityId,
    kind,
    requestId: Number(requestId),
  };
}

export async function requestTelegramTargetConnect(args: {
  communityId: Types.ObjectId | string;
  communityTitle: string;
  telegramUserId: number;
  kind: TelegramTargetKind;
}): Promise<void> {
  const requestId = randomInt(1, 2_147_483_647);
  const pendingAction = `repost_telegram:${String(args.communityId)}:${args.kind}:${requestId}`;
  const isChannel = args.kind === 'channel';

  await setPendingAction(args.telegramUserId, pendingAction);

  try {
    await bot.telegram.sendMessage(
      args.telegramUserId,
      isChannel
        ? dictionary.bot.repostTelegramChannelPrompt(args.communityTitle)
        : dictionary.bot.repostTelegramGroupPrompt(args.communityTitle),
      {
        reply_markup: {
          keyboard: [
            [
              {
                text: isChannel
                  ? dictionary.bot.repostTelegramChooseChannelButton
                  : dictionary.bot.repostTelegramChooseGroupButton,
                request_chat: {
                  request_id: requestId,
                  chat_is_channel: isChannel,
                  bot_is_member: true,
                },
              },
            ],
          ],
          resize_keyboard: true,
          one_time_keyboard: true,
        },
      }
    );
  } catch (error) {
    await setPendingAction(args.telegramUserId, null);
    throw error;
  }
}

export async function saveTelegramTarget(args: {
  communityId: Types.ObjectId | string;
  chatId: number;
  chatType: 'channel' | 'group' | 'supergroup';
  title: string;
  username: string | null;
}): Promise<TelegramTargetLean> {
  const target = await TelegramTargetModel.findOneAndUpdate(
    { communityId: args.communityId, chatId: args.chatId },
    {
      $set: {
        chatType: args.chatType,
        title: args.title,
        username: args.username,
        enabled: true,
        lastError: null,
        lastNotifiedError: null,
        connectedAt: new Date(),
      },
    },
    { upsert: true, returnDocument: 'after' }
  ).lean<TelegramTargetLean>();

  if (!target) {
    throw new Error('Не удалось сохранить Telegram-направление');
  }

  await TelegramRepostJobModel.updateMany(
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

  return target;
}

export async function setTelegramTargetEnabled(
  targetId: Types.ObjectId | string,
  communityId: Types.ObjectId | string,
  enabled: boolean
): Promise<TelegramTargetLean | null> {
  const target = await TelegramTargetModel.findOneAndUpdate(
    { _id: targetId, communityId },
    { $set: enabled ? { enabled, lastNotifiedError: null } : { enabled } },
    { returnDocument: 'after' }
  ).lean<TelegramTargetLean>();

  if (target && enabled) {
    await TelegramRepostJobModel.updateMany(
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

export async function disconnectTelegramTarget(
  targetId: string,
  communityId: Types.ObjectId | string
): Promise<TelegramTargetLean | null> {
  const target = await TelegramTargetModel.findOneAndDelete({
    _id: targetId,
    communityId,
  }).lean<TelegramTargetLean>();

  if (!target) {
    return null;
  }

  await Promise.all([
    TelegramPublicationModel.deleteMany({ targetId: target._id }),
    TelegramRepostJobModel.deleteMany({ targetId: target._id }),
  ]);

  return target;
}
