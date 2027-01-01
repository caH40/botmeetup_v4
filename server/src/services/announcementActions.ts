import type { QueryFilter } from 'mongoose';

import { bot } from '../bot/instance.js';
import { AnnouncementModel, type Announcement } from '../models/Announcement.js';
import { CommunityModel } from '../models/Community.js';
import { PollModel } from '../models/Poll.js';
import { TrackModel } from '../models/Track.js';
import { cancelledAnnouncementPhotoStorageKey } from '../utils/storageKeys.js';
import { describeTelegramError, withTelegramRetry } from '../utils/telegramError.js';
import { editTelegramPhoto } from '../utils/telegramPhoto.js';
import { getAnnouncementCaption, type AnnouncementLean } from './announcementViews.js';
import { withCancelledRibbon } from './cancelledAnnouncementPhoto.js';
import { enqueueTelegramRepostForAnnouncement } from './telegramRepost.js';
import {
  deleteStorageObject,
  getStorageObject,
  putStorageObject,
  PUBLIC_CACHE_CONTROL,
} from './storage.js';
import { enqueueVkSyncForAnnouncement } from './vkSync.js';

function logError(prefix: string, error: unknown): void {
  console.error(prefix, describeTelegramError(error));
}

function isMessageNotFound(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const description = (
    error as Error & { response?: { description?: string } }
  ).response?.description;
  const message = (description ?? error.message).toLowerCase();

  return (
    message.includes('message to delete not found') ||
    message.includes('message not found')
  );
}

export async function cancelAnnouncementRecord(
  filter: QueryFilter<Announcement>,
  actorId: number
): Promise<AnnouncementLean | null> {
  const now = new Date();
  const updated = await AnnouncementModel.findOneAndUpdate(
    {
      ...filter,
      status: 'published',
      startAt: { $gt: now },
    },
    {
      $set: {
        status: 'cancelled',
        cancelledAt: now,
        cancelledBy: actorId,
      },
    },
    { returnDocument: 'after' }
  ).lean<AnnouncementLean>();

  if (!updated) {
    return null;
  }

  try {
    const community = await CommunityModel.findById(updated.communityId).lean();

    if (!community) {
      throw new Error('Сообщество объявления не найдено');
    }

    const caption = await getAnnouncementCaption(updated);
    const sourcePhoto = await getStorageObject(updated.photoKey);
    const photo = await withCancelledRibbon(sourcePhoto);
    const cancelledPhotoKey = cancelledAnnouncementPhotoStorageKey(String(updated._id));

    await putStorageObject({
      key: cancelledPhotoKey,
      body: photo,
      contentType: 'image/jpeg',
      cacheControl: PUBLIC_CACHE_CONTROL,
    });

    try {
      await withTelegramRetry(() =>
        editTelegramPhoto({
          chatId: community.channelId,
          messageId: updated.channelMessageId,
          photo,
          filename: 'cancelled.jpg',
          contentType: 'image/jpeg',
          caption,
          parseMode: 'HTML',
        })
      );
    } catch (error) {
      await deleteStorageObject(cancelledPhotoKey).catch((cleanupError: unknown) =>
        logError('Не удалось удалить фото после ошибки отмены:', cleanupError)
      );
      throw error;
    }

    await AnnouncementModel.updateOne(
      { _id: updated._id },
      { $set: { cancelledPhotoKey } }
    ).catch((error: unknown) =>
      logError('Не удалось сохранить ключ фото отменённого объявления:', error)
    );
  } catch (error) {
    await AnnouncementModel.updateOne(
      { _id: updated._id, status: 'cancelled' },
      { $set: { status: 'published', cancelledAt: null, cancelledBy: null } }
    );
    throw error;
  }

  const poll = await PollModel.findOne({ announcementId: updated._id }).lean();
  const pollChatId = poll?.chatId;

  if (poll?.messageId && pollChatId) {
    await withTelegramRetry(() =>
      bot.telegram.stopPoll(pollChatId, poll.messageId!)
    ).catch((error: unknown) =>
      logError('Не удалось остановить опрос после отмены объявления:', error)
    );
  }

  await enqueueVkSyncForAnnouncement(updated._id, 'upsert');
  await enqueueTelegramRepostForAnnouncement(updated._id, 'upsert');

  return updated;
}

export async function deleteAnnouncementRecord(
  filter: QueryFilter<Announcement>,
  actorId: number
): Promise<{ announcement: AnnouncementLean; failures: number } | null> {
  const now = new Date();
  const updated = await AnnouncementModel.findOneAndUpdate(
    filter,
    {
      $set: {
        status: 'deleted',
        deletedAt: now,
        deletedBy: actorId,
      },
    },
    { returnDocument: 'after' }
  ).lean<AnnouncementLean>();

  if (!updated) {
    return null;
  }

  const community = await CommunityModel.findById(updated.communityId).lean();
  const poll = await PollModel.findOne({ announcementId: updated._id }).lean();
  const targets = new Map<string, { chatId: number; messageId: number }>();
  const addTarget = (chatId: unknown, messageId: unknown): void => {
    if (typeof chatId !== 'number' || typeof messageId !== 'number') {
      return;
    }

    targets.set(`${chatId}:${messageId}`, { chatId, messageId });
  };

  addTarget(community?.channelId, updated.channelMessageId);

  if (community) {
    addTarget(community.discussionChatId, updated.discussionMessageId);
    addTarget(community.discussionChatId, updated.weatherMessageId);
    addTarget(community.discussionChatId, updated.trackMessageId);
  }

  addTarget(poll?.chatId ?? community?.discussionChatId, poll?.messageId);

  let failures = 0;

  for (const target of targets.values()) {
    try {
      await withTelegramRetry(() =>
        bot.telegram.deleteMessage(target.chatId, target.messageId)
      );
    } catch (error) {
      if (!isMessageNotFound(error)) {
        failures += 1;
        logError('Не удалось удалить сообщение объявления:', error);
      }
    }
  }

  const deleteStorageKeys = async (keys: string[]): Promise<void> => {
    for (const key of new Set(keys)) {
      try {
        await deleteStorageObject(key);
      } catch (error) {
        failures += 1;
        logError('Не удалось удалить файл объявления:', error);
      }
    }
  };

  await deleteStorageKeys(
    [updated.photoKey, updated.cancelledPhotoKey].filter(
      (key): key is string => typeof key === 'string' && key.length > 0
    )
  );

  if (updated.trackId) {
    try {
      const trackUsedElsewhere = await AnnouncementModel.exists({
        _id: { $ne: updated._id },
        trackId: updated.trackId,
        status: { $ne: 'deleted' },
      });

      if (!trackUsedElsewhere) {
        const track = await TrackModel.findById(updated.trackId).lean();

        if (track) {
          const failuresBeforeTrack = failures;
          await deleteStorageKeys([track.gpxKey, track.imageKey]);

          if (failures === failuresBeforeTrack) {
            await TrackModel.deleteOne({ _id: track._id });
          }
        }
      }
    } catch (error) {
      failures += 1;
      logError('Не удалось удалить трек объявления:', error);
    }
  }

  await enqueueVkSyncForAnnouncement(updated._id, 'delete');
  await enqueueTelegramRepostForAnnouncement(updated._id, 'delete');

  return { announcement: updated, failures };
}
