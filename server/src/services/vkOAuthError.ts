import { isAxiosError } from 'axios';

export class VkOAuthError extends Error {
  readonly retryable: boolean;
  readonly providerCode: string | null;
  readonly httpStatus: number | null;

  constructor(
    message: string,
    retryable: boolean,
    meta: { providerCode?: string | null; httpStatus?: number | null } = {}
  ) {
    super(message);
    this.name = 'VkOAuthError';
    this.retryable = retryable;
    this.providerCode = meta.providerCode ?? null;
    this.httpStatus = meta.httpStatus ?? null;
  }
}

type VkOAuthErrorPayload = {
  error?: unknown;
  error_description?: unknown;
};

export function describeVkOAuthError(error: unknown): string {
  if (error instanceof VkOAuthError) {
    const parts = [error.name];

    if (error.httpStatus !== null) {
      parts.push(`HTTP ${error.httpStatus}`);
    }

    if (error.providerCode) {
      parts.push(error.providerCode);
    }

    if (error.message) {
      parts.push(error.message);
    }

    return parts.join(' | ').slice(0, 1000);
  }

  if (isAxiosError(error)) {
    const parts = ['AxiosError'];

    if (error.code) {
      parts.push(error.code);
    }

    if (error.response?.status) {
      parts.push(`HTTP ${error.response.status}`);
    }

    const responseData = error.response?.data as VkOAuthErrorPayload | undefined;

    if (typeof responseData?.error === 'string' && responseData.error) {
      parts.push(responseData.error);
    }

    if (
      typeof responseData?.error_description === 'string' &&
      responseData.error_description
    ) {
      parts.push(responseData.error_description);
    } else if (error.message) {
      parts.push(error.message);
    }

    return parts.join(' | ').slice(0, 1000);
  }

  if (error instanceof Error) {
    return error.message.slice(0, 1000);
  }

  return 'unknown';
}
