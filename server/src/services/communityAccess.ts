import { bot } from '../bot/instance.js';
import type { Community } from '../models/Community.js';

const ADMIN_STATUSES = new Set(['administrator', 'creator']);
const MEMBER_STATUSES = new Set(['creator', 'administrator', 'member']);

export function isAdminStatus(status: string): boolean {
  return ADMIN_STATUSES.has(status);
}

export function isOwnerStatus(status: string): boolean {
  return status === 'creator';
}

export type CommunityAccessCheck = 'ok' | 'not_owner' | 'error';

export async function checkChannelMembership(
  channelId: number,
  userId: number
): Promise<boolean | null> {
  try {
    const member = await bot.telegram.getChatMember(channelId, userId);

    if (member.status === 'restricted') {
      return member.is_member === true;
    }

    return MEMBER_STATUSES.has(member.status);
  } catch (error) {
    console.error(
      'Не удалось проверить подписку на канал:',
      error instanceof Error ? error.name : 'unknown'
    );

    return null;
  }
}

/**
 * Проверяет, что пользователь по-прежнему владелец канала сообщества.
 * Владение группой и участие в ней проверяются при /addchannel: после подключения
 * владелец может выйти из группы, чтобы не читать поток обсуждения.
 */
export async function checkCommunityChannelOwner(
  community: Pick<Community, 'channelId'>,
  userId: number
): Promise<CommunityAccessCheck> {
  try {
    const channelMember = await bot.telegram.getChatMember(community.channelId, userId);

    return isOwnerStatus(channelMember.status) ? 'ok' : 'not_owner';
  } catch (error) {
    console.error(
      'Не удалось проверить права владельца канала:',
      error instanceof Error ? error.name : 'unknown'
    );

    return 'error';
  }
}

export type CommunityDiscussionCheck =
  | 'ok'
  | 'no_link'
  | 'mismatch'
  | 'bot_not_admin'
  | 'error';

/**
 * Проверяет, что Telegram всё ещё связывает канал с группой из записи сообщества
 * и что бот остаётся администратором этой группы.
 */
export async function checkCommunityDiscussionLink(
  community: Pick<Community, 'channelId' | 'discussionChatId'>,
  botId: number
): Promise<CommunityDiscussionCheck> {
  const [channelResult, botMemberResult] = await Promise.allSettled([
    bot.telegram.getChat(community.channelId),
    bot.telegram.getChatMember(community.discussionChatId, botId),
  ]);

  if (channelResult.status === 'rejected') {
    console.error(
      'Не удалось проверить привязку группы обсуждения:',
      channelResult.reason instanceof Error ? channelResult.reason.name : 'unknown'
    );

    return 'error';
  }

  const channel = channelResult.value;

  if (channel.type !== 'channel') {
    return 'error';
  }

  if (!channel.linked_chat_id) {
    return 'no_link';
  }

  if (channel.linked_chat_id !== community.discussionChatId) {
    return 'mismatch';
  }

  if (botMemberResult.status === 'rejected') {
    console.error(
      'Не удалось проверить права бота в группе обсуждения:',
      botMemberResult.reason instanceof Error
        ? botMemberResult.reason.name
        : 'unknown'
    );

    return 'bot_not_admin';
  }

  return isAdminStatus(botMemberResult.value.status) ? 'ok' : 'bot_not_admin';
}
