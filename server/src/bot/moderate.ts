import { DateTime } from 'luxon';
import type { Types } from 'mongoose';
import type { Context } from 'telegraf';
import type { InlineKeyboardMarkup } from 'telegraf/types';

import { getDictionary } from '../i18n/index.js';
import { AnnouncementModel, type Announcement } from '../models/Announcement.js';
import { CommunityModel, type Community } from '../models/Community.js';
import {
  cancelAnnouncementRecord,
  deleteAnnouncementRecord,
} from '../services/announcementActions.js';
import { checkCommunityChannelOwner } from '../services/communityAccess.js';
import { setPendingAction, upsertTelegramUser } from '../services/users.js';
import { isActivityType } from '../utils/activity.js';
import { escapeHtml } from '../utils/html.js';
import { isObjectIdString } from '../utils/http.js';
import { describeTelegramError } from '../utils/telegramError.js';
import { bot } from './instance.js';

const dictionary = getDictionary();
const t = dictionary.bot.moderate;
const editT = dictionary.bot.edit;
const rideonT = dictionary.bot.rideon;
const PAGE_SIZE = 8;

const CB = {
  communities: 'mod_communities',
  communityPrefix: 'mod_community:',
  listPrefix: 'mod_list:',
  viewPrefix: 'mod_view:',
  cancelPrefix: 'mod_cancel:',
  cancelConfirmPrefix: 'mod_cancel_confirm:',
  deletePrefix: 'mod_delete:',
  deleteConfirmPrefix: 'mod_delete_confirm:',
} as const;

type AnnouncementLean = Announcement & { _id: Types.ObjectId };
type CommunityLean = Community & { _id: Types.ObjectId };
type MessageMode = 'edit' | 'reply';

type LoadedCommunity =
  | { ok: true; community: CommunityLean }
  | { ok: false; message: string };

type LoadedAnnouncement =
  | { ok: true; announcement: AnnouncementLean; community: CommunityLean }
  | { ok: false; message: string };

type Screen = { text: string; keyboard: InlineKeyboardMarkup };

function logError(prefix: string, error: unknown): void {
  console.error(prefix, describeTelegramError(error));
}

function capture(ctx: Context, index = 1): string | undefined {
  return (ctx as Context & { match?: RegExpExecArray | null }).match?.[index];
}

function parsePage(value: string | undefined): number {
  const page = Number(value);

  return Number.isSafeInteger(page) && page >= 0 ? page : 0;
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

function activityLabel(announcement: AnnouncementLean): string {
  return isActivityType(announcement.activityType)
    ? rideonT.activityTypes[announcement.activityType]
    : '—';
}

function statusLabel(announcement: AnnouncementLean): string {
  if (announcement.status === 'cancelled') {
    return t.statusCancelled;
  }

  if (
    announcement.status === 'finished' ||
    (announcement.status === 'published' && announcement.startAt.getTime() <= Date.now())
  ) {
    return t.statusFinished;
  }

  return t.statusPublished;
}

function authorLabel(announcement: AnnouncementLean): string {
  return announcement.authorUsername
    ? `@${announcement.authorUsername}`
    : `ID ${announcement.authorTelegramId}`;
}

function buildModerationCard(
  announcement: AnnouncementLean,
  community: CommunityLean
): string {
  const { date, time } = formatStart(announcement);

  return [
    `<b>${escapeHtml(t.cardTitle)}</b>`,
    `<b>${editT.community}:</b> ${escapeHtml(community.title)}`,
    `<b>${editT.activityType}:</b> ${escapeHtml(activityLabel(announcement))}`,
    `<b>${editT.startDate}:</b> ${date}`,
    `<b>${editT.startTime}:</b> ${time}`,
    `<b>${editT.distance}:</b> ${escapeHtml(announcement.distance)}`,
    `<b>${editT.status}:</b> ${escapeHtml(statusLabel(announcement))}`,
    `<b>${t.author}:</b> ${escapeHtml(authorLabel(announcement))}`,
  ].join('\n');
}

function listItemLabel(announcement: AnnouncementLean): string {
  const start = DateTime.fromJSDate(announcement.startAt)
    .setZone(announcement.timezone)
    .setLocale('ru');
  const dateTime = start.isValid ? start.toFormat('dd.MM.yyyy HH:mm') : '—';

  return `${dateTime} · ${activityLabel(announcement)} · ${statusLabel(announcement)}`;
}

async function renderScreen(
  ctx: Context,
  mode: MessageMode,
  text: string,
  keyboard?: InlineKeyboardMarkup
): Promise<void> {
  if (mode === 'edit') {
    try {
      await ctx.editMessageText(text, {
        parse_mode: 'HTML',
        reply_markup: keyboard ?? { inline_keyboard: [] },
      });
    } catch (error) {
      if (!isMessageNotModified(error)) {
        throw error;
      }
    }

    return;
  }

  await ctx.reply(text, {
    parse_mode: 'HTML',
    ...(keyboard ? { reply_markup: keyboard } : {}),
  });
}

async function loadOwnedCommunity(
  communityId: string,
  userId: number
): Promise<LoadedCommunity> {
  if (!isObjectIdString(communityId)) {
    return { ok: false, message: t.accessDenied };
  }

  const community = await CommunityModel.findOne({
    _id: communityId,
    ownerTelegramId: userId,
    isActive: true,
  }).lean<CommunityLean>();

  if (!community) {
    return { ok: false, message: t.accessDenied };
  }

  const access = await checkCommunityChannelOwner(community, userId);

  if (access === 'error') {
    return { ok: false, message: t.accessError };
  }

  if (access !== 'ok') {
    return { ok: false, message: t.accessDenied };
  }

  return { ok: true, community };
}

async function loadAnnouncement(
  announcementId: string,
  userId: number
): Promise<LoadedAnnouncement> {
  if (!isObjectIdString(announcementId)) {
    return { ok: false, message: t.unavailable };
  }

  const announcement = await AnnouncementModel.findOne({
    _id: announcementId,
    status: { $ne: 'deleted' },
  }).lean<AnnouncementLean>();

  if (!announcement) {
    return { ok: false, message: t.unavailable };
  }

  const community = await loadOwnedCommunity(String(announcement.communityId), userId);

  if (!community.ok) {
    return community;
  }

  return { ok: true, announcement, community: community.community };
}

async function buildModerationList(
  community: CommunityLean,
  page: number
): Promise<Screen | null> {
  const filter = {
    communityId: community._id,
    status: { $in: ['published', 'cancelled', 'finished'] as const },
  };
  const total = await AnnouncementModel.countDocuments(filter);

  if (total === 0) {
    return null;
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const announcements = await AnnouncementModel.find(filter)
    .sort({ startAt: -1, _id: -1 })
    .skip(safePage * PAGE_SIZE)
    .limit(PAGE_SIZE)
    .lean<AnnouncementLean[]>();

  const rows: InlineKeyboardMarkup['inline_keyboard'] = announcements.map(
    (announcement) => [
      {
        text: listItemLabel(announcement),
        callback_data: `${CB.viewPrefix}${String(announcement._id)}:${safePage}`,
      },
    ]
  );
  const navigation: InlineKeyboardMarkup['inline_keyboard'][number] = [];

  if (safePage > 0) {
    navigation.push({
      text: '⬅️',
      callback_data: `${CB.listPrefix}${String(community._id)}:${safePage - 1}`,
    });
  }

  if (safePage < totalPages - 1) {
    navigation.push({
      text: '➡️',
      callback_data: `${CB.listPrefix}${String(community._id)}:${safePage + 1}`,
    });
  }

  if (navigation.length) {
    rows.push(navigation);
  }

  rows.push([
    {
      text: t.backToCommunities,
      callback_data: CB.communities,
    },
  ]);

  return {
    text: `<b>${escapeHtml(t.listTitle(community.title))}</b>\n${escapeHtml(t.listHint)}\n<i>${escapeHtml(t.page(safePage + 1, totalPages))}</i>`,
    keyboard: { inline_keyboard: rows },
  };
}

async function showModerationList(
  ctx: Context,
  mode: MessageMode,
  community: CommunityLean,
  page: number
): Promise<void> {
  const screen = await buildModerationList(community, page);

  if (!screen) {
    await renderScreen(ctx, mode, t.noAnnouncements, {
      inline_keyboard: [
        [{ text: t.backToCommunities, callback_data: CB.communities }],
      ],
    });
    return;
  }

  await renderScreen(ctx, mode, screen.text, screen.keyboard);
}

function communitiesKeyboard(communities: CommunityLean[]): InlineKeyboardMarkup {
  return {
    inline_keyboard: communities.map((community) => [
      {
        text: community.channelUsername
          ? `${community.title} (@${community.channelUsername})`
          : community.title,
        callback_data: `${CB.communityPrefix}${String(community._id)}`,
      },
    ]),
  };
}

async function showCommunities(ctx: Context, mode: MessageMode): Promise<void> {
  const from = ctx.from;

  if (!from) {
    return;
  }

  const communities = await CommunityModel.find({
    ownerTelegramId: from.id,
    isActive: true,
  })
    .sort({ createdAt: 1 })
    .lean<CommunityLean[]>();

  if (!communities.length) {
    await renderScreen(ctx, mode, t.noCommunities);
    return;
  }

  if (communities.length === 1) {
    const community = communities[0]!;
    const loaded = await loadOwnedCommunity(String(community._id), from.id);

    if (!loaded.ok) {
      await renderScreen(ctx, mode, loaded.message);
      return;
    }

    await showModerationList(ctx, mode, loaded.community, 0);
    return;
  }

  await renderScreen(ctx, mode, t.chooseCommunity, communitiesKeyboard(communities));
}

function backToListKeyboard(communityId: string): InlineKeyboardMarkup {
  return {
    inline_keyboard: [
      [{ text: t.backToList, callback_data: `${CB.listPrefix}${communityId}:0` }],
      [{ text: t.backToCommunities, callback_data: CB.communities }],
    ],
  };
}

async function notifyAuthor(
  ctx: Context,
  announcement: AnnouncementLean,
  community: CommunityLean,
  kind: 'cancel' | 'delete'
): Promise<void> {
  if (announcement.authorTelegramId === ctx.from?.id) {
    return;
  }

  const text =
    kind === 'cancel'
      ? t.cancelNotification(community.title)
      : t.deleteNotification(community.title);

  await ctx.telegram
    .sendMessage(announcement.authorTelegramId, text)
    .catch((error: unknown) =>
      logError('Не удалось уведомить автора объявления:', error)
    );
}

async function runCallback(
  ctx: Context,
  handler: () => Promise<string | null>
): Promise<void> {
  try {
    const alertText = await handler();

    if (alertText) {
      await ctx.answerCbQuery(alertText, { show_alert: true }).catch(() => undefined);
    } else {
      await ctx.answerCbQuery().catch(() => undefined);
    }
  } catch (error) {
    logError('Ошибка команды /moderate:', error);
    await ctx.answerCbQuery(t.actionError, { show_alert: true }).catch(() => undefined);
  }
}

export function registerModerate(): void {
  bot.command('moderate', async (ctx) => {
    try {
      const from = ctx.from;

      if (!from) {
        return;
      }

      await upsertTelegramUser(from);
      await setPendingAction(from.id, null);
      await showCommunities(ctx, 'reply');
    } catch (error) {
      logError('Ошибка команды /moderate:', error);
      await ctx.reply(t.actionError).catch(() => undefined);
    }
  });

  bot.action(CB.communities, (ctx) =>
    runCallback(ctx, async () => {
      await showCommunities(ctx, 'edit');
      return null;
    })
  );

  bot.action(/^mod_community:([a-f0-9]{24})$/i, (ctx) =>
    runCallback(ctx, async () => {
      const from = ctx.from;
      const id = capture(ctx);

      if (!from || !id) {
        return t.accessDenied;
      }

      const loaded = await loadOwnedCommunity(id, from.id);

      if (!loaded.ok) {
        return loaded.message;
      }

      await showModerationList(ctx, 'edit', loaded.community, 0);
      return null;
    })
  );

  bot.action(/^mod_list:([a-f0-9]{24}):(\d+)$/i, (ctx) =>
    runCallback(ctx, async () => {
      const from = ctx.from;
      const id = capture(ctx, 1);
      const page = parsePage(capture(ctx, 2));

      if (!from || !id) {
        return t.accessDenied;
      }

      const loaded = await loadOwnedCommunity(id, from.id);

      if (!loaded.ok) {
        return loaded.message;
      }

      await showModerationList(ctx, 'edit', loaded.community, page);
      return null;
    })
  );

  bot.action(/^mod_view:([a-f0-9]{24}):(\d+)$/i, (ctx) =>
    runCallback(ctx, async () => {
      const from = ctx.from;
      const id = capture(ctx, 1);
      const page = parsePage(capture(ctx, 2));

      if (!from || !id) {
        return t.unavailable;
      }

      const loaded = await loadAnnouncement(id, from.id);

      if (!loaded.ok) {
        return loaded.message;
      }

      const { announcement, community } = loaded;
      const now = Date.now();
      const rows: InlineKeyboardMarkup['inline_keyboard'] = [];

      if (
        announcement.status === 'published' &&
        announcement.startAt.getTime() > now
      ) {
        rows.push([
          {
            text: t.cancelButton,
            callback_data: `${CB.cancelPrefix}${String(announcement._id)}`,
          },
        ]);
      }

      rows.push([
        {
          text: t.deleteButton,
          callback_data: `${CB.deletePrefix}${String(announcement._id)}`,
        },
      ]);
      rows.push([
        {
          text: t.backToList,
          callback_data: `${CB.listPrefix}${String(community._id)}:${page}`,
        },
      ]);

      await renderScreen(ctx, 'edit', buildModerationCard(announcement, community), {
        inline_keyboard: rows,
      });
      return null;
    })
  );

  bot.action(/^mod_cancel:([a-f0-9]{24})$/i, (ctx) =>
    runCallback(ctx, async () => {
      const from = ctx.from;
      const id = capture(ctx);

      if (!from || !id) {
        return t.unavailable;
      }

      const loaded = await loadAnnouncement(id, from.id);

      if (!loaded.ok) {
        return loaded.message;
      }

      const { announcement, community } = loaded;

      if (
        announcement.status !== 'published' ||
        announcement.startAt.getTime() <= Date.now()
      ) {
        return t.unavailable;
      }

      await renderScreen(
        ctx,
        'edit',
        `<b>${t.cancelConfirm}</b>\n\n${buildModerationCard(announcement, community)}\n\n${t.cancelConfirmHint}`,
        {
          inline_keyboard: [
            [
              {
                text: t.cancelConfirmButton,
                callback_data: `${CB.cancelConfirmPrefix}${String(announcement._id)}`,
              },
            ],
            [
              {
                text: editT.back,
                callback_data: `${CB.viewPrefix}${String(announcement._id)}:0`,
              },
            ],
          ],
        }
      );
      return null;
    })
  );

  bot.action(/^mod_delete:([a-f0-9]{24})$/i, (ctx) =>
    runCallback(ctx, async () => {
      const from = ctx.from;
      const id = capture(ctx);

      if (!from || !id) {
        return t.unavailable;
      }

      const loaded = await loadAnnouncement(id, from.id);

      if (!loaded.ok) {
        return loaded.message;
      }

      const { announcement, community } = loaded;

      await renderScreen(
        ctx,
        'edit',
        `<b>${t.deleteConfirm}</b>\n\n${buildModerationCard(announcement, community)}\n\n${t.deleteConfirmHint}`,
        {
          inline_keyboard: [
            [
              {
                text: t.deleteConfirmButton,
                callback_data: `${CB.deleteConfirmPrefix}${String(announcement._id)}`,
              },
            ],
            [
              {
                text: editT.back,
                callback_data: `${CB.viewPrefix}${String(announcement._id)}:0`,
              },
            ],
          ],
        }
      );
      return null;
    })
  );

  bot.action(/^mod_cancel_confirm:([a-f0-9]{24})$/i, (ctx) =>
    runCallback(ctx, async () => {
      const from = ctx.from;
      const id = capture(ctx);

      if (!from || !id) {
        return t.unavailable;
      }

      const loaded = await loadAnnouncement(id, from.id);

      if (!loaded.ok) {
        return loaded.message;
      }

      const { announcement, community } = loaded;
      const updated = await cancelAnnouncementRecord(
        { _id: announcement._id, communityId: community._id },
        from.id
      );

      if (!updated) {
        return t.unavailable;
      }

      await notifyAuthor(ctx, updated, community, 'cancel');
      await renderScreen(ctx, 'edit', t.cancelled, backToListKeyboard(String(community._id)));
      return null;
    })
  );

  bot.action(/^mod_delete_confirm:([a-f0-9]{24})$/i, (ctx) =>
    runCallback(ctx, async () => {
      const from = ctx.from;
      const id = capture(ctx);

      if (!from || !id) {
        return t.unavailable;
      }

      const loaded = await loadAnnouncement(id, from.id);

      if (!loaded.ok) {
        return loaded.message;
      }

      const { announcement, community } = loaded;
      const result = await deleteAnnouncementRecord(
        { _id: announcement._id, communityId: community._id, status: { $ne: 'deleted' } },
        from.id
      );

      if (!result) {
        return t.unavailable;
      }

      await notifyAuthor(ctx, result.announcement, community, 'delete');
      await renderScreen(
        ctx,
        'edit',
        result.failures > 0 ? t.deletedWithWarnings : t.deleted,
        backToListKeyboard(String(community._id))
      );
      return null;
    })
  );
}
