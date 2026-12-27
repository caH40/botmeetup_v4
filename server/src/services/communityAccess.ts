import { bot } from '../bot/instance.js';
import type { Community } from '../models/Community.js';

const ADMIN_STATUSES = new Set(['administrator', 'creator']);
const MEMBER_STATUSES = new Set(['creator', 'administrator', 'member']);

export function isAdminStatus(status: string): boolean {
  return ADMIN_STATUSES.has(status);
}

export type CommunityAccessCheck = 'ok' | 'not_admin' | 'error';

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
 * Проверяет, что пользователь по-прежнему администратор и канала, и группы.
 */
export async function checkCommunityAdmin(
  community: Pick<Community, 'channelId' | 'discussionChatId'>,
  userId: number
): Promise<CommunityAccessCheck> {
  try {
    const [channelMember, groupMember] = await Promise.all([
      bot.telegram.getChatMember(community.channelId, userId),
      bot.telegram.getChatMember(community.discussionChatId, userId),
    ]);

    return isAdminStatus(channelMember.status) && isAdminStatus(groupMember.status)
      ? 'ok'
      : 'not_admin';
  } catch (error) {
    console.error(
      'Не удалось проверить админские права:',
      error instanceof Error ? error.name : 'unknown'
    );

    return 'error';
  }
}
