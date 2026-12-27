import { describe, expect, it } from 'vitest';

import {
  CHANNEL_BOT_ID,
  pollVoterDisplayName,
  resolvePollVoter,
} from './pollVoter.js';

describe('resolvePollVoter', () => {
  it('распознаёт голос от имени канала', () => {
    const voter = resolvePollVoter({
      voter_chat: { id: -1001234567890, title: 'Велоклуб' },
      user: { id: CHANNEL_BOT_ID, first_name: 'Channel' },
    });

    expect(voter).toEqual({
      kind: 'chat',
      chatId: -1001234567890,
      title: 'Велоклуб',
      username: null,
    });
    expect(voter && pollVoterDisplayName(voter, 'Участник')).toBe('Велоклуб');
  });

  it('распознаёт обычного пользователя', () => {
    const voter = resolvePollVoter({
      user: { id: 42, first_name: 'Иван', username: 'ivan' },
    });

    expect(voter).toEqual({
      kind: 'user',
      userId: 42,
      username: 'ivan',
      firstName: 'Иван',
    });
    expect(voter && pollVoterDisplayName(voter, 'Участник')).toBe('Иван');
  });

  it('не считает @Channel_Bot обычным пользователем без voter_chat', () => {
    expect(
      resolvePollVoter({
        user: { id: CHANNEL_BOT_ID, first_name: 'Channel' },
      })
    ).toBeNull();
  });

  it('использует fallback, если имени нет', () => {
    const voter = resolvePollVoter({
      voter_chat: { id: -1001 },
    });

    expect(voter && pollVoterDisplayName(voter, 'Участник')).toBe('Участник');
  });
});
