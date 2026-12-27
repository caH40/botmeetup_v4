import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { validateInitData } from './telegram-init-data.js';

const BOT_TOKEN = '123456:TEST_TOKEN';
const USER = { id: 42, first_name: 'Иван', username: 'ivan' };

function signInitData(params: Record<string, string>, botToken: string): string {
  const searchParams = new URLSearchParams(params);
  const checkLines = [...searchParams.entries()]
    .map(([key, value]) => `${key}=${value}`)
    .sort();
  const secretKey = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const hash = createHmac('sha256', secretKey).update(checkLines.join('\n')).digest('hex');

  searchParams.set('hash', hash);

  return searchParams.toString();
}

function makeInitData(authDate: number, botToken = BOT_TOKEN): string {
  return signInitData(
    {
      auth_date: String(authDate),
      query_id: 'AAH-test',
      user: JSON.stringify(USER),
    },
    botToken
  );
}

describe('validateInitData', () => {
  it('принимает корректно подписанные данные', () => {
    const initData = makeInitData(Math.floor(Date.now() / 1000));
    const result = validateInitData(initData, BOT_TOKEN);

    expect(result?.user.id).toBe(42);
    expect(result?.queryId).toBe('AAH-test');
  });

  it('отклоняет данные с другим токеном', () => {
    const initData = makeInitData(Math.floor(Date.now() / 1000));

    expect(validateInitData(initData, '123456:OTHER_TOKEN')).toBeNull();
  });

  it('отклоняет просроченные данные', () => {
    const initData = makeInitData(Math.floor(Date.now() / 1000) - 200_000);

    expect(validateInitData(initData, BOT_TOKEN)).toBeNull();
  });

  it('отклоняет испорченные данные', () => {
    expect(validateInitData('not-an-init-data', BOT_TOKEN)).toBeNull();
  });
});
