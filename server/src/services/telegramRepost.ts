import type { Types } from 'mongoose';

import { bot } from '../bot/instance.js';
import { AnnouncementModel } from '../models/Announcement.js';
import { CommunityModel } from '../models/Community.js';
import { TelegramPublicationModel } from '../models/TelegramPublication.js';
import {
  TelegramRepostJobModel,
  type TelegramRepostJob,
} from '../models/TelegramRepostJob.js';
import {
  TelegramTargetModel,
  type TelegramTarget,
} from '../models/TelegramTarget.js';
import { describeTelegramError, isTransientTelegramError, withTelegramRetry } from '../utils/telegramError.js';
import type { AnnouncementLean } from './announcementViews.js';
import { getAnnouncementCaption } from './announcementViews.js';
import {
  buildTelegramRepostCaption,
  buildTelegramSourceUrl,
  SOURCE_LINK_LABEL,
} from './telegramRepostCaption.js';
import { notifyTelegramRepostError } from './repostErrorNotifications.js';

const WORKER_INTERVAL_MS = 5_000;
const JOBS_PER_TICK = 10;
const MAX_ATTEMPTS = 8;

type TelegramTargetLean = TelegramTarget & { _id: Types.ObjectId };
type TelegramRepostJobLean = TelegramRepostJob & { _id: Types.ObjectId };

function logError(prefix: string, error: unknown): void {
  console.error(prefix, describeTelegramError(error));
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message.slice(0, 500);
  }

  return 'Неизвестная ошибка Telegram';
}

function getTelegramErrorCode(error: unknown): number | null {
  if (!error || typeof error !== 'object') {
    return null;
  }

  const response = (
    error as { response?: { error_code?: unknown } }
  ).response;
  const code = response?.error_code;

  return typeof code === 'number' ? code : null;
}

function getTelegramErrorDescription(error: unknown): string {
  if (!error || typeof error !== 'object') {
    return '';
  }

  const description = (
    error as { response?: { description?: unknown } }
  ).response?.description;

  return typeof description === 'string'
    ? description.toLowerCase()
    : error instanceof Error
      ? error.message.toLowerCase()
      : '';
}

function isMessageNotModified(error: unknown): boolean {
  return getTelegramErrorDescription(error).includes('message is not modified');
}

function isMessageNotFound(error: unknown): boolean {
  const description = getTelegramErrorDescription(error);

  return (
    description.includes('message to edit not found') ||
    description.includes('message to delete not found') ||
    description.includes('message not found')
  );
}

function isTelegramRepostRetryable(error: unknown): boolean {
  if (isTransientTelegramError(error)) {
    return true;
  }

  const code = getTelegramErrorCode(error);

  return code === 429 || (code !== null && code >= 500);
}

function retryDelay(attempts: number): number {
  return Math.min(60 * 60_000, 5_000 * 2 ** Math.min(attempts, 8));
}

export async function enqueueTelegramRepostForAnnouncement(
  announcementId: Types.ObjectId | string,
  action: 'upsert' | 'delete'
): Promise<void> {
  try {
    const announcement = await AnnouncementModel.findById(announcementId)
      .select('communityId')
      .lean();

    if (!announcement) {
      return;
    }

    const targets = await TelegramTargetModel.find({
      communityId: announcement.communityId,
    })
      .select('_id')
      .lean();

    if (!targets.length) {
      return;
    }

    for (const target of targets) {
      await TelegramRepostJobModel.updateOne(
        { announcementId: announcement._id, targetId: target._id },
        {
          $set: {
            communityId: announcement.communityId,
            action,
            status: 'pending',
            attempts: 0,
            nextAttemptAt: new Date(),
            lastError: null,
          },
          $inc: { revision: 1 },
        },
        { upsert: true }
      );
    }
  } catch (error) {
    logError('Не удалось поставить объявление в очередь Telegram:', error);
  }
}

async function deleteTelegramPublication(
  target: TelegramTargetLean,
  announcementId: Types.ObjectId
): Promise<void> {
  const publication = await TelegramPublicationModel.findOne({
    announcementId,
    targetId: target._id,
  }).lean();

  if (!publication) {
    return;
  }

  try {
    await withTelegramRetry(() =>
      bot.telegram.deleteMessage(target.chatId, publication.messageId)
    );
  } catch (error) {
    if (!isMessageNotFound(error)) {
      throw error;
    }
  }

  await TelegramPublicationModel.deleteOne({ _id: publication._id });
}

async function upsertTelegramPublication(
  target: TelegramTargetLean,
  job: TelegramRepostJobLean
): Promise<void> {
  const announcement = await AnnouncementModel.findById(job.announcementId)
    .lean<AnnouncementLean>();

  if (!announcement || announcement.status === 'deleted') {
    await deleteTelegramPublication(target, job.announcementId);
    return;
  }

  const community = await CommunityModel.findById(announcement.communityId).lean();

  if (!community) {
    throw new Error('Сообщество объявления не найдено');
  }

  const sourceCaption = await getAnnouncementCaption(announcement);
  const sourceUrl = buildTelegramSourceUrl({
    channelId: community.channelId,
    channelUsername: community.channelUsername ?? null,
    channelMessageId: announcement.channelMessageId,
  });
  const { caption } = buildTelegramRepostCaption(sourceCaption, sourceUrl);
  const replyMarkup = sourceUrl
    ? {
        inline_keyboard: [
          [{ text: SOURCE_LINK_LABEL, url: sourceUrl }],
        ],
      }
    : undefined;
  const sourcePhotoKey =
    announcement.status === 'cancelled'
      ? announcement.cancelledPhotoKey ?? announcement.photoKey
      : announcement.photoKey;
  let publication = await TelegramPublicationModel.findOne({
    announcementId: announcement._id,
    targetId: target._id,
  }).lean();

  if (publication && publication.sourcePhotoKey !== sourcePhotoKey) {
    try {
      await withTelegramRetry(() =>
        bot.telegram.deleteMessage(target.chatId, publication!.messageId)
      );
    } catch (error) {
      if (!isMessageNotFound(error)) {
        throw error;
      }
    }

    await TelegramPublicationModel.deleteOne({ _id: publication._id });
    publication = null;
  }

  if (publication) {
    try {
      await withTelegramRetry(() =>
        bot.telegram.editMessageCaption(
          target.chatId,
          publication!.messageId,
          undefined,
          caption,
          {
            parse_mode: 'HTML',
            ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
          }
        )
      );
      return;
    } catch (error) {
      if (isMessageNotModified(error)) {
        return;
      }

      if (!isMessageNotFound(error)) {
        throw error;
      }

      await TelegramPublicationModel.deleteOne({ _id: publication._id });
    }
  }

  const sent = await withTelegramRetry(() =>
    bot.telegram.copyMessage(
      target.chatId,
      community.channelId,
      announcement.channelMessageId,
      {
        caption,
        parse_mode: 'HTML',
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }
    )
  );

  await TelegramPublicationModel.findOneAndUpdate(
    { announcementId: announcement._id, targetId: target._id },
    {
      $set: {
        communityId: announcement.communityId,
        messageId: sent.message_id,
        sourcePhotoKey,
        sourceChannelMessageId: announcement.channelMessageId,
      },
    },
    { upsert: true, returnDocument: 'after' }
  );
}

async function syncTelegramRepostJob(
  target: TelegramTargetLean,
  job: TelegramRepostJobLean
): Promise<void> {
  if (job.action === 'delete') {
    await deleteTelegramPublication(target, job.announcementId);
    return;
  }

  await upsertTelegramPublication(target, job);
}

async function handleTelegramJobError(
  job: TelegramRepostJobLean,
  target: TelegramTargetLean,
  error: unknown
): Promise<void> {
  const message = describeError(error);
  const attempts = job.attempts + 1;

  logError(
    `Не удалось синхронизировать объявление ${String(job.announcementId)} с Telegram:`,
    error
  );

  const canRetry = isTelegramRepostRetryable(error) && attempts < MAX_ATTEMPTS;

  await TelegramRepostJobModel.updateOne(
    { _id: job._id, revision: job.revision },
    canRetry
      ? {
          $set: {
            status: 'pending',
            attempts,
            nextAttemptAt: new Date(Date.now() + retryDelay(attempts)),
            lastError: message,
          },
        }
      : {
          $set: {
            status: 'error',
            attempts,
            nextAttemptAt: null,
            lastError: message,
          },
        }
  );
  await TelegramTargetModel.updateOne(
    { _id: target._id },
    { $set: { lastError: message } }
  );

  if (!canRetry) {
    await notifyTelegramRepostError(target._id, message);
  }
}

async function processTelegramJob(job: TelegramRepostJobLean): Promise<void> {
  const target = await TelegramTargetModel.findById(job.targetId).lean<TelegramTargetLean>();

  if (!target || !target.enabled) {
    return;
  }

  try {
    await syncTelegramRepostJob(target, job);
    await TelegramRepostJobModel.updateOne(
      { _id: job._id, revision: job.revision },
      {
        $set: {
          status: 'done',
          nextAttemptAt: null,
          lastError: null,
        },
      }
    );
    await TelegramTargetModel.updateOne(
      { _id: target._id },
      { $set: { lastError: null, lastNotifiedError: null } }
    );
  } catch (error) {
    await handleTelegramJobError(job, target, error);
  }
}

export async function processPendingTelegramReposts(): Promise<void> {
  const targets = await TelegramTargetModel.find({ enabled: true })
    .select('_id')
    .lean();

  if (!targets.length) {
    return;
  }

  const jobs = await TelegramRepostJobModel.find({
    status: 'pending',
    targetId: { $in: targets.map((target) => target._id) },
    nextAttemptAt: { $lte: new Date() },
  })
    .sort({ nextAttemptAt: 1, createdAt: 1 })
    .limit(JOBS_PER_TICK)
    .lean<TelegramRepostJobLean[]>();

  for (const job of jobs) {
    await processTelegramJob(job);
  }
}

export function startTelegramRepostWorker(): () => void {
  let running = false;
  let stopped = false;

  const tick = (): void => {
    if (running || stopped) {
      return;
    }

    running = true;
    void processPendingTelegramReposts()
      .catch((error: unknown) =>
        logError('Ошибка очереди Telegram-репостов:', error)
      )
      .finally(() => {
        running = false;
      });
  };

  const timer = setInterval(tick, WORKER_INTERVAL_MS);
  tick();

  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
