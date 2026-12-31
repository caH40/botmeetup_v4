import { DateTime } from 'luxon';
import type { Types } from 'mongoose';
import type { Context } from 'telegraf';
import type { InlineKeyboardMarkup } from 'telegraf/types';

import { getDictionary } from '../i18n/index.js';
import { AnnouncementModel, type Announcement } from '../models/Announcement.js';
import { CommunityModel, type Community } from '../models/Community.js';
import { PollModel } from '../models/Poll.js';
import { TrackModel } from '../models/Track.js';
import { UserModel } from '../models/User.js';
import { getAnnouncementCaption } from '../services/announcementViews.js';
import { withCancelledRibbon } from '../services/cancelledAnnouncementPhoto.js';
import {
  deleteStorageObject,
  getStorageObject,
  putStorageObject,
  PUBLIC_CACHE_CONTROL,
} from '../services/storage.js';
import { setPendingAction, upsertTelegramUser } from '../services/users.js';
import { isActivityType } from '../utils/activity.js';
import { escapeHtml } from '../utils/html.js';
import { isObjectIdString } from '../utils/http.js';
import { cancelledAnnouncementPhotoStorageKey } from '../utils/storageKeys.js';
import { describeTelegramError, withTelegramRetry } from '../utils/telegramError.js';
import { editTelegramPhoto } from '../utils/telegramPhoto.js';
import { bot } from './instance.js';
import { startEditingDraft } from './rideon.js';

const dictionary = getDictionary();
const t = dictionary.bot.edit;
const rideonT = dictionary.bot.rideon;

type AnnouncementLean = Announcement & { _id: Types.ObjectId };
type CommunityLean = Community & { _id: Types.ObjectId };

const CB = {
  edit: 'edit_edit:',
  cancel: 'edit_cancel:',
  cancelConfirm: 'edit_cancel_confirm:',
  delete: 'edit_delete:',
  deleteConfirm: 'edit_delete_confirm:',
  card: 'edit_card:',
} as const;

function logError(prefix: string, error: unknown): void {
  console.error(prefix, describeTelegramError(error));
}

function matchValue(ctx: Context): string | undefined {
  return (ctx as Context & { match?: RegExpExecArray | null }).match?.[1];
}

function isMessageNotModified(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const description = (
    error as Error & { response?: { description?: string } }
  ).response?.description;

  return (description ?? error.message).toLowerCase().includes('message is not modified');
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

function getAnnouncementId(ctx: Context): string | null {
  const value = matchValue(ctx);

  return value && isObjectIdString(value) ? value : null;
}

async function clearEditListMessages(
  ctx: Context,
  userId: number,
  keepMessageId?: number
): Promise<void> {
  const user = await UserModel.findOne({ telegramId: userId })
    .select({ editListMessageIds: 1 })
    .lean();
  const messageIds = user?.editListMessageIds ?? [];

  if (!messageIds.length) {
    return;
  }

  if (keepMessageId !== undefined && !messageIds.includes(keepMessageId)) {
    return;
  }

  const chatId = ctx.chat?.id ?? userId;
  const idsToDelete = messageIds.filter((messageId) => messageId !== keepMessageId);

  await Promise.all(
    idsToDelete.map(async (messageId) => {
      try {
        await ctx.telegram.deleteMessage(chatId, messageId);
      } catch (error) {
        if (!isMessageNotFound(error)) {
          logError('Не удалось удалить другую карточку /edit:', error);
        }
      }
    })
  );

  await UserModel.updateOne(
    { telegramId: userId },
    { $set: { editListMessageIds: [] } }
  );
}

function actionableFilter(
  userId: number,
  now: Date
): {
  authorTelegramId: number;
  $or: Array<Record<string, unknown>>;
} {
  return {
    authorTelegramId: userId,
    $or: [
      { status: 'cancelled' },
      { status: 'published', startAt: { $gt: now } },
    ],
  };
}

function formatStart(announcement: AnnouncementLean): { date: string; time: string } {
  const start = DateTime.fromJSDate(announcement.startAt)
    .setZone(announcement.timezone)
    .setLocale('ru');

  if (!start.isValid) {
    return { date: '—', time: '—' };
  }

  const date = start.toFormat('ccc, dd.MM.yyyy');

  return {
    date: date.charAt(0).toUpperCase() + date.slice(1),
    time: start.toFormat('H:mm'),
  };
}

function buildAnnouncementCard(
  announcement: AnnouncementLean,
  community: CommunityLean | null,
  title: string
): string {
  const { date, time } = formatStart(announcement);
  const typeLabel = isActivityType(announcement.activityType)
    ? rideonT.activityTypes[announcement.activityType]
    : '—';
  const statusLabel =
    announcement.status === 'cancelled' ? t.statusCancelled : t.statusPublished;

  return [
    `<b>${escapeHtml(title)}</b>`,
    `<b>${t.community}:</b> ${escapeHtml(community?.title ?? '—')}`,
    `<b>${t.activityType}:</b> ${escapeHtml(typeLabel)}`,
    `<b>${t.startDate}:</b> ${date}`,
    `<b>${t.startTime}:</b> ${time}`,
    `<b>${t.distance}:</b> ${escapeHtml(announcement.distance)}`,
    `<b>${t.status}:</b> ${statusLabel}`,
  ].join('\n');
}

function buildCardKeyboard(announcement: AnnouncementLean): InlineKeyboardMarkup {
  const id = String(announcement._id);
  const rows: InlineKeyboardMarkup['inline_keyboard'] = [];

  if (announcement.status === 'published') {
    rows.push([
      { text: t.buttonEdit, callback_data: `${CB.edit}${id}` },
      { text: t.buttonCancel, callback_data: `${CB.cancel}${id}` },
    ]);
  }

  rows.push([{ text: t.buttonDelete, callback_data: `${CB.delete}${id}` }]);

  return { inline_keyboard: rows };
}

async function editCardMessage(
  ctx: Context,
  text: string,
  replyMarkup?: InlineKeyboardMarkup
): Promise<void> {
  try {
    await ctx.editMessageText(text, {
      parse_mode: 'HTML',
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
  } catch (error) {
    if (!isMessageNotModified(error)) {
      throw error;
    }
  }
}

async function showCard(
  ctx: Context,
  announcement: AnnouncementLean,
  community: CommunityLean | null
): Promise<void> {
  await editCardMessage(
    ctx,
    buildAnnouncementCard(announcement, community, t.singleTitle),
    buildCardKeyboard(announcement)
  );
}

async function showConfirmation(
  ctx: Context,
  announcement: AnnouncementLean,
  community: CommunityLean | null,
  kind: 'cancel' | 'delete'
): Promise<void> {
  const id = String(announcement._id);
  const text =
    kind === 'cancel'
      ? `<b>${t.cancelConfirm}</b>\n\n${buildAnnouncementCard(announcement, community, t.singleTitle)}\n\n${t.cancelConfirmHint}`
      : `<b>${t.deleteConfirm}</b>\n\n${buildAnnouncementCard(announcement, community, t.singleTitle)}\n\n${t.deleteConfirmHint}`;
  const confirmButton =
    kind === 'cancel'
      ? {
          text: t.cancelConfirmButton,
          callback_data: `${CB.cancelConfirm}${id}`,
        }
      : {
          text: t.deleteConfirmButton,
          callback_data: `${CB.deleteConfirm}${id}`,
        };

  await editCardMessage(ctx, text, {
    inline_keyboard: [
      [confirmButton],
      [{ text: t.back, callback_data: `${CB.card}${id}` }],
    ],
  });
}

async function setUnavailable(ctx: Context): Promise<void> {
  await editCardMessage(ctx, t.unavailable).catch(() => undefined);
}

async function cancelAnnouncement(
  ctx: Context,
  announcementId: string,
  userId: number
): Promise<boolean> {
  const now = new Date();
  const updated = await AnnouncementModel.findOneAndUpdate(
    {
      _id: announcementId,
      authorTelegramId: userId,
      status: 'published',
      startAt: { $gt: now },
    },
    {
      $set: {
        status: 'cancelled',
        cancelledAt: now,
        cancelledBy: userId,
      },
    },
    { returnDocument: 'after' }
  ).lean<AnnouncementLean>();

  if (!updated) {
    return false;
  }

  try {
    const community = await CommunityModel.findById(updated.communityId).lean<CommunityLean>();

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

  await editCardMessage(ctx, t.cancelled, { inline_keyboard: [] }).catch(
    (error: unknown) =>
      logError('Не удалось показать подтверждение отмены объявления:', error)
  );

  return true;
}

async function deleteAnnouncement(
  ctx: Context,
  announcementId: string,
  userId: number
): Promise<boolean> {
  const now = new Date();
  const filter = {
    _id: announcementId,
    ...actionableFilter(userId, now),
  };
  const updated = await AnnouncementModel.findOneAndUpdate(
    filter,
    {
      $set: {
        status: 'deleted',
        deletedAt: now,
        deletedBy: userId,
      },
    },
    { returnDocument: 'after' }
  ).lean<AnnouncementLean>();

  if (!updated) {
    return false;
  }

  const community = await CommunityModel.findById(updated.communityId).lean<CommunityLean>();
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

  await editCardMessage(
    ctx,
    failures > 0 ? t.deletedWithWarnings : t.deleted,
    { inline_keyboard: [] }
  ).catch((error: unknown) =>
    logError('Не удалось показать подтверждение удаления объявления:', error)
  );

  return true;
}

async function runCallback(
  ctx: Context,
  handler: () => Promise<string | null | void>
): Promise<void> {
  try {
    const from = ctx.from;
    const currentMessageId = ctx.callbackQuery?.message?.message_id;

    if (from && typeof currentMessageId === 'number') {
      await clearEditListMessages(ctx, from.id, currentMessageId).catch(
        (error: unknown) => logError('Не удалось очистить список /edit:', error)
      );
    }

    const alertText = await handler();

    if (alertText) {
      await ctx.answerCbQuery(alertText, { show_alert: true }).catch(() => undefined);
    } else {
      await ctx.answerCbQuery().catch(() => undefined);
    }
  } catch (error) {
    logError('Ошибка команды /edit:', error);
    await ctx
      .answerCbQuery(t.actionError, { show_alert: true })
      .catch(() => undefined);
  }
}

export function registerEdit(): void {
  bot.command('edit', async (ctx) => {
    try {
      const from = ctx.from;

      if (!from) {
        return;
      }

      await upsertTelegramUser(from);
      await setPendingAction(from.id, null);

      const announcements = await AnnouncementModel.find(
        actionableFilter(from.id, new Date())
      )
        .sort({ createdAt: -1 })
        .lean<AnnouncementLean[]>();

      await clearEditListMessages(ctx, from.id).catch((error: unknown) =>
        logError('Не удалось очистить предыдущий список /edit:', error)
      );

      if (!announcements.length) {
        await ctx.reply(t.noAnnouncements);
        return;
      }

      const communities = await CommunityModel.find({
        _id: { $in: announcements.map((announcement) => announcement.communityId) },
      }).lean<CommunityLean[]>();
      const communityById = new Map(
        communities.map((community) => [String(community._id), community])
      );

      const messageIds: number[] = [];

      for (const [index, announcement] of announcements.entries()) {
        const community = communityById.get(String(announcement.communityId)) ?? null;

        const message = await ctx.reply(
          buildAnnouncementCard(announcement, community, t.cardTitle(index + 1)),
          {
            parse_mode: 'HTML',
            reply_markup: buildCardKeyboard(announcement),
          }
        );
        messageIds.push(message.message_id);
      }

      await UserModel.updateOne(
        { telegramId: from.id },
        { $set: { editListMessageIds: messageIds } }
      );
    } catch (error) {
      logError('Ошибка команды /edit:', error);
      await ctx.reply(t.actionError).catch(() => undefined);
    }
  });

  bot.action(/^edit_edit:(.+)$/, (ctx) =>
    runCallback(ctx, async () => {
      const id = getAnnouncementId(ctx);

      return id ? startEditingDraft(ctx, id) : t.unavailable;
    })
  );

  bot.action(/^edit_card:(.+)$/, (ctx) =>
    runCallback(ctx, async () => {
      const from = ctx.from;
      const id = getAnnouncementId(ctx);

      if (!from) {
        return t.unavailable;
      }

      const announcement = id
        ? await AnnouncementModel.findOne({
            _id: id,
            ...actionableFilter(from.id, new Date()),
          }).lean<AnnouncementLean>()
        : null;

      if (!announcement) {
        await setUnavailable(ctx);
        return t.unavailable;
      }

      const community = await CommunityModel.findById(
        announcement.communityId
      ).lean<CommunityLean>();
      await showCard(ctx, announcement, community);

      return null;
    })
  );

  bot.action(/^edit_cancel:(.+)$/, (ctx) =>
    runCallback(ctx, async () => {
      const from = ctx.from;
      const id = getAnnouncementId(ctx);

      if (!from) {
        return t.unavailable;
      }

      const announcement = id
        ? await AnnouncementModel.findOne({
            _id: id,
            ...actionableFilter(from.id, new Date()),
          }).lean<AnnouncementLean>()
        : null;

      if (!announcement) {
        await setUnavailable(ctx);
        return t.unavailable;
      }

      const community = await CommunityModel.findById(
        announcement.communityId
      ).lean<CommunityLean>();
      await showConfirmation(ctx, announcement, community, 'cancel');

      return null;
    })
  );

  bot.action(/^edit_delete:(.+)$/, (ctx) =>
    runCallback(ctx, async () => {
      const from = ctx.from;
      const id = getAnnouncementId(ctx);

      if (!from) {
        return t.unavailable;
      }

      const announcement = id
        ? await AnnouncementModel.findOne({
            _id: id,
            ...actionableFilter(from.id, new Date()),
          }).lean<AnnouncementLean>()
        : null;

      if (!announcement) {
        await setUnavailable(ctx);
        return t.unavailable;
      }

      const community = await CommunityModel.findById(
        announcement.communityId
      ).lean<CommunityLean>();
      await showConfirmation(ctx, announcement, community, 'delete');

      return null;
    })
  );

  bot.action(/^edit_cancel_confirm:(.+)$/, (ctx) =>
    runCallback(ctx, async () => {
      const from = ctx.from;
      const id = getAnnouncementId(ctx);

      if (!from || !id) {
        return t.unavailable;
      }

      const announcement = await AnnouncementModel.findOne({
        _id: id,
        authorTelegramId: from.id,
        status: 'published',
        startAt: { $gt: new Date() },
      }).lean();

      if (!announcement) {
        await setUnavailable(ctx);
        return t.unavailable;
      }

      const cancelled = await cancelAnnouncement(ctx, id, from.id);

      if (!cancelled) {
        await setUnavailable(ctx);
        return t.unavailable;
      }

      return null;
    })
  );

  bot.action(/^edit_delete_confirm:(.+)$/, (ctx) =>
    runCallback(ctx, async () => {
      const from = ctx.from;
      const id = getAnnouncementId(ctx);

      if (!from || !id) {
        return t.unavailable;
      }

      const announcement = await AnnouncementModel.findOne({
        _id: id,
        ...actionableFilter(from.id, new Date()),
      }).lean();

      if (!announcement) {
        await setUnavailable(ctx);
        return t.unavailable;
      }

      const deleted = await deleteAnnouncement(ctx, id, from.id);

      if (!deleted) {
        await setUnavailable(ctx);
        return t.unavailable;
      }

      return null;
    })
  );
}
