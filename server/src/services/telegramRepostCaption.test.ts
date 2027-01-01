import { describe, expect, it } from 'vitest';

import {
  buildTelegramRepostCaption,
  buildTelegramSourceUrl,
  SOURCE_LINK_LABEL,
} from './telegramRepostCaption.js';

describe('buildTelegramSourceUrl', () => {
  it('строит ссылку для публичного канала', () => {
    expect(
      buildTelegramSourceUrl({
        channelId: -1001234567890,
        channelUsername: 'meetupkmv',
        channelMessageId: 42,
      })
    ).toBe('https://t.me/meetupkmv/42');
  });

  it('строит внутреннюю ссылку для приватного канала', () => {
    expect(
      buildTelegramSourceUrl({
        channelId: -1001234567890,
        channelUsername: null,
        channelMessageId: 42,
      })
    ).toBe('https://t.me/c/1234567890/42');
  });

  it('не строит ссылку без корректного id сообщения', () => {
    expect(
      buildTelegramSourceUrl({
        channelId: -1001234567890,
        channelUsername: 'meetupkmv',
        channelMessageId: 0,
      })
    ).toBeNull();
  });
});

describe('buildTelegramRepostCaption', () => {
  it('добавляет ссылку на источник в конец подписи', () => {
    expect(buildTelegramRepostCaption('Текст объявления', 'https://t.me/c/1/2')).toEqual({
      caption: `Текст объявления\n\n<a href="https://t.me/c/1/2">${SOURCE_LINK_LABEL}</a>`,
      sourceLinkInCaption: true,
    });
  });

  it('не превышает лимит подписи Telegram', () => {
    const result = buildTelegramRepostCaption('а'.repeat(1024), 'https://t.me/c/1/2');

    expect(result.caption).toHaveLength(1024);
    expect(result.sourceLinkInCaption).toBe(false);
  });

  it('не добавляет ссылку без адреса источника', () => {
    expect(buildTelegramRepostCaption('Текст объявления', null)).toEqual({
      caption: 'Текст объявления',
      sourceLinkInCaption: false,
    });
  });
});
