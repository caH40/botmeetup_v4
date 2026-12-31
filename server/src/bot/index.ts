import type { InlineKeyboardMarkup } from 'telegraf/types';

import { getDictionary } from '../i18n/index.js';
import { CommunityModel } from '../models/Community.js';
import { CommunityMemberModel } from '../models/CommunityMember.js';
import { DraftModel } from '../models/Draft.js';
import { UserModel } from '../models/User.js';
import { isAdminStatus, isOwnerStatus } from '../services/communityAccess.js';
import { setPendingAction, upsertTelegramUser } from '../services/users.js';
import { buildPublicUrl } from '../utils/url.js';
import { registerEdit } from './edit.js';
import { bot } from './instance.js';
import { handleRideonDraftInput, registerRideon } from './rideon.js';
import { registerRideonDiscussion } from './rideonDiscussion.js';

const dictionary = getDictionary();

type ForwardOriginLike = {
  chat?: { id?: number; type?: string };
};

function parseChannelIdentifier(text: string): string | number | null {
  const value = text.trim();

  if (!value) {
    return null;
  }

  if (/^-?\d+$/.test(value)) {
    return Number(value);
  }

  const linkMatch = value.match(
    /(?:https?:\/\/)?(?:t\.me|telegram\.me)\/([A-Za-z][A-Za-z0-9_]{3,})/i
  );

  if (linkMatch?.[1]) {
    return `@${linkMatch[1]}`;
  }

  const usernameMatch = value.match(/^@?([A-Za-z][A-Za-z0-9_]{3,})$/);

  if (usernameMatch?.[1]) {
    return `@${usernameMatch[1]}`;
  }

  return null;
}

function getForwardedChannelId(message: unknown): number | null {
  const origin = (message as { forward_origin?: ForwardOriginLike }).forward_origin;

  if (origin?.chat?.type === 'channel' && typeof origin.chat.id === 'number') {
    return origin.chat.id;
  }

  return null;
}

function settingsKeyboard(url: string): InlineKeyboardMarkup {
  return {
    inline_keyboard: [[{ text: dictionary.bot.openSettingsButton, web_app: { url } }]],
  };
}

bot.use(async (ctx, next) => {
  const messageText =
    ctx.message && 'text' in ctx.message ? ctx.message.text : undefined;
  const isCommand = Boolean(messageText?.startsWith('/'));

  if (isCommand && ctx.chat?.type !== 'private') {
    await ctx.reply(dictionary.bot.privateChatOnly).catch(() => undefined);
    return;
  }

  if (isCommand && ctx.from) {
    await DraftModel.updateOne(
      { telegramUserId: ctx.from.id, step: { $ne: null } },
      { $set: { step: null } }
    ).catch(() => undefined);
  }

  return next();
});

bot.start(async (ctx) => {
  const from = ctx.from;

  if (from) {
    await upsertTelegramUser(from);
    await setPendingAction(from.id, null);
  }

  await ctx.reply(dictionary.bot.start);
});

bot.help(async (ctx) => {
  const from = ctx.from;

  if (from) {
    await upsertTelegramUser(from);
    await setPendingAction(from.id, null);
  }

  await ctx.reply(dictionary.bot.help, {
    reply_markup: {
      inline_keyboard: [
        [
          {
            text: dictionary.bot.helpGuideButton,
            url: buildPublicUrl('/mini-app/guide.html'),
          },
        ],
      ],
    },
  });
});

bot.command('addchannel', async (ctx) => {
  const from = ctx.from;

  if (!from) {
    return;
  }

  await upsertTelegramUser(from);
  await setPendingAction(from.id, 'addchannel');
  await ctx.reply(dictionary.bot.addChannelPrompt);
});

bot.command('settings', async (ctx) => {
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
      const channel =
        community.channelUsername ? ` (@${community.channelUsername})` : '';

      return `• ${community.title}${channel}`;
    })
    .join('\n');

  const firstCommunity = communities[0];
  const url =
    communities.length === 1 && firstCommunity
      ? buildPublicUrl('/mini-app/settings', { community: String(firstCommunity._id) })
      : buildPublicUrl('/mini-app/settings');

  await ctx.reply(`${dictionary.bot.settingsHeader}${lines}${dictionary.bot.settingsHint}`, {
    reply_markup: settingsKeyboard(url),
  });
});

registerRideon();
registerEdit();

for (const commandName of ['moderate'] as const) {
  bot.command(commandName, async (ctx) => {
    if (ctx.from) {
      await setPendingAction(ctx.from.id, null);
    }

    await ctx.reply(dictionary.bot.inDevelopment);
  });
}

bot.on('message', async (ctx, next) => {
  try {
    if (ctx.chat?.type !== 'private' || !ctx.from || !ctx.message) {
      return next();
    }

    const text = 'text' in ctx.message ? ctx.message.text : undefined;

    if (text?.startsWith('/')) {
      return next();
    }

    const user = await UserModel.findOne({ telegramId: ctx.from.id }).lean();

    if (user?.pendingAction !== 'addchannel') {
      const handled = await handleRideonDraftInput(ctx);

      if (handled) {
        return;
      }

      return next();
    }

    const from = ctx.from;
    const forwardedChannelId = getForwardedChannelId(ctx.message);
    const identifier =
      forwardedChannelId ?? (text ? parseChannelIdentifier(text) : null);

    if (identifier === null) {
      await ctx.reply(dictionary.bot.addChannelPrompt);
      return;
    }

    let chat;

    try {
      chat = await ctx.telegram.getChat(identifier);
    } catch {
      await ctx.reply(dictionary.bot.addChannelNotFound);
      return;
    }

    if (chat.type !== 'channel') {
      await ctx.reply(dictionary.bot.addChannelNotChannel);
      return;
    }

    const linkedChatId = chat.linked_chat_id;

    if (!linkedChatId) {
      await ctx.reply(dictionary.bot.addChannelNoGroup);
      return;
    }

    let botIsAdmin = false;

    try {
      const [channelMember, groupMember] = await Promise.all([
        ctx.telegram.getChatMember(chat.id, ctx.botInfo.id),
        ctx.telegram.getChatMember(linkedChatId, ctx.botInfo.id),
      ]);

      botIsAdmin = isAdminStatus(channelMember.status) && isAdminStatus(groupMember.status);
    } catch (error) {
      console.error(
        'Не удалось проверить права бота:',
        error instanceof Error ? error.name : 'unknown'
      );
    }

    if (!botIsAdmin) {
      await ctx.reply(dictionary.bot.addChannelBotNotAdmin);
      return;
    }

    let userIsOwner = false;
    let channelStatus: string | null = null;
    let groupStatus: string | null = null;

    try {
      const [channelMember, groupMember] = await Promise.all([
        ctx.telegram.getChatMember(chat.id, from.id),
        ctx.telegram.getChatMember(linkedChatId, from.id),
      ]);

      channelStatus = channelMember.status;
      groupStatus = groupMember.status;
      userIsOwner = isOwnerStatus(channelStatus) && isOwnerStatus(groupStatus);
    } catch (error) {
      console.error(
        'Не удалось проверить права владельца:',
        error instanceof Error ? error.name : 'unknown'
      );
    }

    if (!userIsOwner) {
      if (channelStatus === 'left') {
        await ctx.reply(dictionary.bot.addChannelUserLeftChannel);
        return;
      }

      if (groupStatus === 'left') {
        await ctx.reply(dictionary.bot.addChannelUserLeftGroup);
        return;
      }

      await ctx.reply(dictionary.bot.addChannelUserNotOwner);
      return;
    }

    const title =
      chat.title?.trim() || (chat.username ? `@${chat.username}` : 'Канал');

    const existingByChannel = await CommunityModel.findOne({ channelId: chat.id }).lean();
    const existingByGroup = await CommunityModel.findOne({
      discussionChatId: linkedChatId,
    }).lean();

    if (existingByChannel) {
      if (
        existingByGroup &&
        String(existingByGroup._id) !== String(existingByChannel._id)
      ) {
        await ctx.reply(dictionary.bot.addChannelGroupAlreadyRegistered);
        return;
      }

      if (existingByChannel.ownerTelegramId !== from.id) {
        await ctx.reply(dictionary.bot.addChannelAlreadyRegistered);
        return;
      }

      if (existingByChannel.discussionChatId === linkedChatId) {
        await ctx.reply(dictionary.bot.addChannelAlreadyRegistered);
        return;
      }

      await CommunityModel.updateOne(
        { _id: existingByChannel._id, ownerTelegramId: from.id },
        { $set: { discussionChatId: linkedChatId } }
      );

      await setPendingAction(from.id, null);

      const url = buildPublicUrl('/mini-app/settings', {
        community: String(existingByChannel._id),
      });

      await ctx.reply(
        dictionary.bot.addChannelGroupUpdated(title),
        { reply_markup: settingsKeyboard(url) }
      );
      return;
    }

    if (existingByGroup) {
      await ctx.reply(dictionary.bot.addChannelGroupAlreadyRegistered);
      return;
    }

    const community = await CommunityModel.create({
      title,
      channelId: chat.id,
      channelUsername: chat.username ?? null,
      discussionChatId: linkedChatId,
      ownerTelegramId: from.id,
    });

    try {
      const roles = new Map<number, 'owner' | 'moderator'>([[from.id, 'owner']]);

      const [channelAdmins, groupAdmins] = await Promise.all([
        ctx.telegram.getChatAdministrators(chat.id).catch(() => []),
        ctx.telegram.getChatAdministrators(linkedChatId).catch(() => []),
      ]);

      for (const member of [...channelAdmins, ...groupAdmins]) {
        if (!member.user.is_bot && member.user.id !== from.id) {
          roles.set(member.user.id, 'moderator');
        }
      }

      await CommunityMemberModel.bulkWrite(
        [...roles.entries()].map(([telegramUserId, role]) => ({
          updateOne: {
            filter: { communityId: community._id, telegramUserId },
            update: {
              $set: { role },
              $setOnInsert: { communityId: community._id, telegramUserId },
            },
            upsert: true,
          },
        }))
      );
    } catch (error) {
      console.error(
        'Не удалось сохранить участников сообщества:',
        error instanceof Error ? error.name : 'unknown'
      );
    }

    await setPendingAction(from.id, null);

    const url = buildPublicUrl('/mini-app/settings', {
      community: String(community._id),
    });

    await ctx.reply(
      dictionary.bot.addChannelSuccess(title),
      { reply_markup: settingsKeyboard(url) }
    );
  } catch (error) {
    console.error(
      'Ошибка подключения канала:',
      error instanceof Error ? error.name : 'unknown'
    );

    await ctx.reply(dictionary.bot.addChannelUnknownError).catch(() => undefined);
  }
});

registerRideonDiscussion();

bot.catch((error) => {
  console.error('Ошибка бота:', error instanceof Error ? error.name : 'unknown');
});

export { bot };
