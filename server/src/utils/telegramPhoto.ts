import axios from 'axios';
import FormData from 'form-data';
import { HttpsProxyAgent } from 'https-proxy-agent';

import { env } from '../config/env.js';
import { normalizeProxyUrl } from './proxy.js';

type TelegramResponse = {
  ok: boolean;
  result?: { message_id: number };
  error_code?: number;
  description?: string;
};

export type SendTelegramPhotoArgs = {
  chatId: number;
  photo: Buffer;
  filename?: string;
  contentType?: string;
  caption?: string;
  parseMode?: 'HTML' | 'MarkdownV2';
  replyToMessageId?: number;
  replyMarkup?: unknown;
};

export type EditTelegramPhotoArgs = Omit<SendTelegramPhotoArgs, 'replyToMessageId'> & {
  messageId: number;
};

async function postTelegramPhotoForm(
  method: 'sendPhoto' | 'editMessageMedia',
  form: FormData
): Promise<{ message_id: number }> {
  const proxyUrl = normalizeProxyUrl(env.PROXY);
  const agent = proxyUrl ? new HttpsProxyAgent(proxyUrl) : undefined;
  const response = await axios.post<TelegramResponse>(
    `https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`,
    form,
    {
      headers: form.getHeaders(),
      ...(agent ? { httpsAgent: agent } : {}),
      proxy: false,
      timeout: 60_000,
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
      validateStatus: () => true,
    }
  );

  if (!response.data.ok || !response.data.result) {
    const error = new Error(`Telegram ${method} failed`) as Error & {
      response?: { error_code?: number; description?: string };
    };
    error.response = {
      error_code: response.data.error_code ?? response.status,
      description: response.data.description,
    };
    throw error;
  }

  return response.data.result;
}

/**
 * Загружает фото в Telegram через axios. Штатный multipart-запрос Telegraf
 * через прокси зависает и обрывается с ECONNRESET; этот путь работает стабильно.
 */
export async function sendTelegramPhoto(
  args: SendTelegramPhotoArgs
): Promise<{ message_id: number }> {
  const form = new FormData();
  form.append('chat_id', String(args.chatId));
  form.append('photo', args.photo, {
    filename: args.filename ?? 'photo.png',
    contentType: args.contentType ?? 'image/png',
  });

  if (args.caption) {
    form.append('caption', args.caption);
  }

  if (args.parseMode) {
    form.append('parse_mode', args.parseMode);
  }

  if (args.replyToMessageId !== undefined) {
    form.append('reply_parameters', JSON.stringify({ message_id: args.replyToMessageId }));
  }

  if (args.replyMarkup !== undefined) {
    form.append('reply_markup', JSON.stringify(args.replyMarkup));
  }

  return postTelegramPhotoForm('sendPhoto', form);
}

export async function editTelegramPhoto(
  args: EditTelegramPhotoArgs
): Promise<{ message_id: number }> {
  const form = new FormData();
  const media: Record<string, string> = {
    type: 'photo',
    media: 'attach://photo',
  };

  if (args.caption !== undefined) {
    media.caption = args.caption;
  }

  if (args.parseMode) {
    media.parse_mode = args.parseMode;
  }

  form.append('chat_id', String(args.chatId));
  form.append('message_id', String(args.messageId));
  form.append('media', JSON.stringify(media));
  form.append('photo', args.photo, {
    filename: args.filename ?? 'photo.png',
    contentType: args.contentType ?? 'image/png',
  });

  if (args.replyMarkup !== undefined) {
    form.append('reply_markup', JSON.stringify(args.replyMarkup));
  }

  return postTelegramPhotoForm('editMessageMedia', form);
}
