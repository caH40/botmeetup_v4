import { createHmac, timingSafeEqual } from 'node:crypto';

export type TelegramWebAppUser = {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  is_premium?: boolean;
};

export type ValidatedInitData = {
  user: TelegramWebAppUser;
  authDate: Date;
  queryId?: string;
};

/**
 * Проверка Telegram WebApp initData (алгоритм для Mini Apps).
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
export function validateInitData(
  initData: string,
  botToken: string,
  maxAgeSeconds = 86_400
): ValidatedInitData | null {
  if (!initData) {
    return null;
  }

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');

  if (!hash) {
    return null;
  }

  const checkLines: string[] = [];

  for (const [key, value] of params.entries()) {
    if (key !== 'hash') {
      checkLines.push(`${key}=${value}`);
    }
  }

  checkLines.sort();

  const secretKey = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const calculatedHash = createHmac('sha256', secretKey)
    .update(checkLines.join('\n'))
    .digest('hex');

  const calculated = Buffer.from(calculatedHash, 'hex');
  const received = Buffer.from(hash, 'hex');

  if (calculated.length !== received.length || !timingSafeEqual(calculated, received)) {
    return null;
  }

  const authDateRaw = Number(params.get('auth_date'));

  if (!Number.isFinite(authDateRaw)) {
    return null;
  }

  const authDate = new Date(authDateRaw * 1000);
  const now = Date.now();

  if (authDate.getTime() > now + 60_000) {
    return null;
  }

  if (now - authDate.getTime() > maxAgeSeconds * 1000) {
    return null;
  }

  const userRaw = params.get('user');

  if (!userRaw) {
    return null;
  }

  try {
    const user = JSON.parse(userRaw) as TelegramWebAppUser;

    if (typeof user.id !== 'number') {
      return null;
    }

    return {
      user,
      authDate,
      queryId: params.get('query_id') ?? undefined,
    };
  } catch {
    return null;
  }
}
