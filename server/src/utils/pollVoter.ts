export const CHANNEL_BOT_ID = 136817688;

export type PollVoterInput = {
  voter_chat?: {
    id?: number;
    title?: string | null;
    username?: string | null;
  } | null;
  user?: {
    id?: number;
    username?: string | null;
    first_name?: string | null;
  } | null;
};

export type PollVoter =
  | {
      kind: 'user';
      userId: number;
      username: string | null;
      firstName: string | null;
    }
  | {
      kind: 'chat';
      chatId: number;
      title: string | null;
      username: string | null;
    };

/**
 * Голос может прийти от пользователя или от имени канала.
 * В последнем случае Telegram присылает voter_chat, а в user кладёт @Channel_Bot.
 */
export function resolvePollVoter(answer: PollVoterInput): PollVoter | null {
  const chat = answer.voter_chat;

  if (chat && typeof chat.id === 'number') {
    return {
      kind: 'chat',
      chatId: chat.id,
      title: chat.title?.trim() || null,
      username: chat.username ?? null,
    };
  }

  const user = answer.user;

  if (!user || typeof user.id !== 'number' || user.id === CHANNEL_BOT_ID) {
    return null;
  }

  return {
    kind: 'user',
    userId: user.id,
    username: user.username ?? null,
    firstName: user.first_name ?? null,
  };
}

export function pollVoterDisplayName(voter: PollVoter, fallback: string): string {
  if (voter.kind === 'chat') {
    return voter.title?.trim() || voter.username?.trim() || fallback;
  }

  return voter.firstName?.trim() || voter.username?.trim() || fallback;
}
