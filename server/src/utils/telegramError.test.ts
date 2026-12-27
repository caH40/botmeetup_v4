import { describe, expect, it } from 'vitest';

import {
  describeTelegramError,
  isTransientTelegramError,
  withTelegramRetry,
} from './telegramError.js';

describe('describeTelegramError', () => {
  it('не выводит message сетевой ошибки, где может быть токен', () => {
    const error = Object.assign(
      new Error('request to https://api.telegram.org/botSECRET/getMe failed'),
      { name: 'FetchError', code: 'ECONNRESET', type: 'system', errno: 'ECONNRESET' }
    );

    const description = describeTelegramError(error);

    expect(description).toContain('FetchError');
    expect(description).toContain('ECONNRESET');
    expect(description).toContain('system');
    expect(description).not.toContain('SECRET');
  });

  it('показывает HTTP-код и описание ошибки Telegram', () => {
    const error = {
      name: 'Error',
      response: {
        error_code: 400,
        description: 'Bad Request: message to edit not found',
      },
    };

    expect(describeTelegramError(error)).toContain('HTTP 400');
    expect(describeTelegramError(error)).toContain('message to edit not found');
  });
});

describe('isTransientTelegramError', () => {
  it('считает сетевые ошибки временными', () => {
    expect(isTransientTelegramError({ name: 'FetchError' })).toBe(true);
    expect(isTransientTelegramError({ code: 'ECONNRESET' })).toBe(true);
  });

  it('не считает ошибки Telegram API временными', () => {
    expect(
      isTransientTelegramError({
        name: 'Error',
        code: 400,
        response: { error_code: 400 },
      })
    ).toBe(false);
  });
});

describe('withTelegramRetry', () => {
  it('повторяет сетевой запрос один раз', async () => {
    let calls = 0;

    const result = await withTelegramRetry(
      async () => {
        calls += 1;

        if (calls === 1) {
          throw { name: 'FetchError', code: 'ECONNRESET' };
        }

        return 'ok';
      },
      { delayMs: 0 }
    );

    expect(result).toBe('ok');
    expect(calls).toBe(2);
  });

  it('не повторяет постоянную ошибку API', async () => {
    let calls = 0;

    await expect(
      withTelegramRetry(
        async () => {
          calls += 1;
          throw { name: 'Error', response: { error_code: 400 } };
        },
        { delayMs: 0 }
      )
    ).rejects.toMatchObject({ response: { error_code: 400 } });
    expect(calls).toBe(1);
  });
});
