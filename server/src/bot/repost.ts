import type { Context } from 'telegraf';

import { getDictionary } from '../i18n/index.js';
import { CommunityModel } from '../models/Community.js';
import { UserModel } from '../models/User.js';
import { isAdminStatus } from '../services/communityAccess.js';
import {
  parseTelegramTargetPendingAction,
  saveTelegramTarget,
} from '../services/telegramTargets.js';
import { setPendingAction, upsertTelegramUser } from '../services/users.js';
import { buildPublicUrl } from '../utils/url.js';
import { bot } from './instance.js';

const dictionary = getDictionary();

type RepostTargetChat = {
  id: number;
  type: 'channel' | 'group' | 'supergroup';
  title?: string;
  username?: string;
};

async function handleTelegramChatShared(ctx: Context): Promise<boolean> {
  const from = ctx.from;
  const message = ctx.message;
  const shared = (
    message as
      | { chat_shared?: { request_id: number; chat_id: number } }
      | undefined
  )?.chat_shared;

  if (!from || !shared) {
    return false;
  }

  const user = await UserModel.findOne({ telegramId: from.id })
    .select('pendingAction')
    .lean();
  const pending = parseTelegramTargetPendingAction(user?.pendingAction);

  if (!pending || pending.requestId !== shared.request_id) {
    await ctx
      .reply(dictionary.bot.repostTelegramExpired)
      .catch(() => undefined);
    return true;
  }

  await setPendingAction(from.id, null);

  const community = await CommunityModel.findOne({
    _id: pending.communityId,
    ownerTelegramId: from.id,
    isActive: true,
  }).lean();

  if (!community) {
    await ctx
      .reply(dictionary.bot.repostTelegramCommunityUnavailable)
      .catch(() => undefined);
    return true;
  }

  let chat;

  try {
    chat = await ctx.telegram.getChat(shared.chat_id);
  } catch {
    await ctx
      .reply(dictionary.bot.repostTelegramChatUnavailable)
      .catch(() => undefined);
    return true;
  }

  const isChannel = pending.kind === 'channel';

  if (
    isChannel
      ? chat.type !== 'channel'
      : chat.type !== 'group' && chat.type !== 'supergroup'
  ) {
    await ctx
      .reply(dictionary.bot.repostTelegramWrongType)
      .catch(() => undefined);
    return true;
  }

  if (
    chat.id === community.channelId ||
    chat.id === community.discussionChatId
  ) {
    await ctx
      .reply(dictionary.bot.repostTelegramSelfTarget)
      .catch(() => undefined);
    return true;
  }

  try {
    const [botMember, ownerMember] = await Promise.all([
      ctx.telegram.getChatMember(chat.id, ctx.botInfo.id),
      ctx.telegram.getChatMember(chat.id, from.id),
    ]);

    if (!isAdminStatus(ownerMember.status)) {
      await ctx
        .reply(dictionary.bot.repostTelegramUserNotAdmin)
        .catch(() => undefined);
      return true;
    }

    const botCanPost =
      isAdminStatus(botMember.status) &&
      (!isChannel ||
        (botMember.status === 'administrator' &&
          botMember.can_post_messages === true));

    if (!botCanPost) {
      await ctx
        .reply(dictionary.bot.repostTelegramBotNotAdmin)
        .catch(() => undefined);
      return true;
    }
  } catch (error) {
    console.error(
      'Не удалось проверить права для Telegram-репоста:',
      error instanceof Error ? error.name : 'unknown'
    );
    await ctx
      .reply(dictionary.bot.repostTelegramChatUnavailable)
      .catch(() => undefined);
    return true;
  }

  const targetChat = chat as unknown as RepostTargetChat;
  const title =
    targetChat.title?.trim() ||
    (targetChat.username
      ? `@${targetChat.username}`
      : isChannel
        ? 'Канал'
        : 'Группа');

  await saveTelegramTarget({
    communityId: community._id,
    chatId: targetChat.id,
    chatType: targetChat.type,
    title,
    username: targetChat.username ?? null,
  });

  const url = buildPublicUrl('/mini-app/reposts', {
    community: String(community._id),
  });
  await ctx
    .reply(dictionary.bot.repostTelegramTargetAdded(title), {
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: dictionary.bot.openRepostsButton,
              web_app: { url },
            },
          ],
        ],
      },
    })
    .catch(() => undefined);

  return true;
}

export function registerRepost(): void {
  bot.command('repost', async (ctx) => {
    try {
      const from = ctx.from;

      if (!from) {
        return;
      }

      await upsertTelegramUser(from);
      await setPendingAction(from.id, null);

      const communities = await CommunityModel.find({
        ownerTelegramId: from.id,
        isActive: true,
      })
        .sort({ createdAt: 1 })
        .lean();

      if (!communities.length) {
        await ctx.reply(dictionary.bot.settingsNoCommunities);
        return;
      }

      const lines = communities
        .map((community) => {
          const channel = community.channelUsername
            ? ` (@${community.channelUsername})`
            : '';

          return `• ${community.title}${channel}`;
        })
        .join('\n');
      const firstCommunity = communities[0];
      const url =
        communities.length === 1 && firstCommunity
          ? buildPublicUrl('/mini-app/reposts', {
              community: String(firstCommunity._id),
            })
          : buildPublicUrl('/mini-app/reposts');

      await ctx.reply(
        `${dictionary.bot.repostsHeader}${lines}${dictionary.bot.repostsHint}`,
        {
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: dictionary.bot.openRepostsButton,
                  web_app: { url },
                },
              ],
            ],
          },
        }
      );
    } catch (error) {
      console.error(
        'Ошибка команды /repost:',
        error instanceof Error ? error.name : 'unknown'
      );
      await ctx.reply(dictionary.bot.unhandledError).catch(() => undefined);
    }
  });

  bot.on('message', async (ctx, next) => {
    try {
      const handled = await handleTelegramChatShared(ctx);

      if (handled) {
        return;
      }
    } catch (error) {
      console.error(
        'Ошибка выбора Telegram-чата для репостов:',
        error instanceof Error ? error.name : 'unknown'
      );
      await ctx
        .reply(dictionary.bot.repostTelegramUnknownError)
        .catch(() => undefined);
      return;
    }

    return next();
  });
}
