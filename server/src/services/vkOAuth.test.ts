import { describe, expect, it } from 'vitest';

import { describeVkOAuthError, VkOAuthError } from './vkOAuthError.js';

describe('describeVkOAuthError', () => {
  it('сохраняет HTTP-статус и код ошибки VK ID', () => {
    const error = new VkOAuthError('Refresh token is invalid', false, {
      providerCode: 'invalid_grant',
      httpStatus: 400,
    });

    expect(describeVkOAuthError(error)).toBe(
      'VkOAuthError | HTTP 400 | invalid_grant | Refresh token is invalid'
    );
  });

  it('не выводит данные запроса для сетевой ошибки', () => {
    const error = Object.assign(new Error('connect ECONNREFUSED'), {
      isAxiosError: true,
      code: 'ECONNREFUSED',
    });

    expect(describeVkOAuthError(error)).toBe(
      'AxiosError | ECONNREFUSED | connect ECONNREFUSED'
    );
  });
});
