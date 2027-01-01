import { getDictionary } from '../i18n/index.js';
import { CommunityModel } from '../models/Community.js';
import { setPendingAction, upsertTelegramUser } from '../services/users.js';
import { buildPublicUrl } from '../utils/url.js';
import { bot } from './instance.js';

const dictionary = getDictionary();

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
}
