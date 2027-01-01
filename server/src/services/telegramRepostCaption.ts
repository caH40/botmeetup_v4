const MAX_TELEGRAM_CAPTION_LENGTH = 1024;
const SOURCE_LINK_LABEL = 'Источник';

export type TelegramSourceLinkInput = {
  channelId: number;
  channelUsername: string | null;
  channelMessageId: number;
};

export function buildTelegramSourceUrl(
  input: TelegramSourceLinkInput
): string | null {
  const messageId = input.channelMessageId;

  if (!Number.isSafeInteger(messageId) || messageId <= 0) {
    return null;
  }

  const username = input.channelUsername?.trim().replace(/^@/, '');

  if (username) {
    return `https://t.me/${encodeURIComponent(username)}/${messageId}`;
  }

  const rawId = String(Math.abs(input.channelId));

  if (!rawId.startsWith('100')) {
    return null;
  }

  const internalId = rawId.slice(3);

  if (!/^\d+$/.test(internalId)) {
    return null;
  }

  return `https://t.me/c/${internalId}/${messageId}`;
}

export function buildTelegramRepostCaption(
  sourceCaption: string,
  sourceUrl: string | null
): { caption: string; sourceLinkInCaption: boolean } {
  if (!sourceUrl) {
    return { caption: sourceCaption, sourceLinkInCaption: false };
  }

  const suffix = `\n\n<a href="${sourceUrl}">${SOURCE_LINK_LABEL}</a>`;
  const caption = `${sourceCaption}${suffix}`;

  if (caption.length <= MAX_TELEGRAM_CAPTION_LENGTH) {
    return { caption, sourceLinkInCaption: true };
  }

  return { caption: sourceCaption, sourceLinkInCaption: false };
}

export { SOURCE_LINK_LABEL };
