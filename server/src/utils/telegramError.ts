const TRANSIENT_NETWORK_CODES = new Set([
  'ECONNABORTED',
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ETIMEDOUT',
  'EPIPE',
  'UND_ERR_BODY_TIMEOUT',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_SOCKET',
]);

type ErrorLike = {
  name?: unknown;
  code?: unknown;
  type?: unknown;
  errno?: unknown;
  response?: {
    error_code?: unknown;
    description?: unknown;
  };
};

export function describeTelegramError(error: unknown): string {
  if (!error || typeof error !== 'object') {
    return 'unknown';
  }

  const candidate = error as ErrorLike;
  const parts: string[] = [];

  if (typeof candidate.name === 'string' && candidate.name) {
    parts.push(candidate.name);
  }

  if (typeof candidate.code === 'string' && candidate.code) {
    parts.push(candidate.code);
  }

  if (typeof candidate.type === 'string' && candidate.type) {
    parts.push(candidate.type);
  }

  if (typeof candidate.errno === 'string' || typeof candidate.errno === 'number') {
    parts.push(String(candidate.errno));
  }

  if (typeof candidate.response?.error_code === 'number') {
    parts.push(`HTTP ${candidate.response.error_code}`);
  }

  if (typeof candidate.response?.description === 'string' && candidate.response.description) {
    parts.push(candidate.response.description.slice(0, 300));
  }

  return [...new Set(parts)].join(' | ') || 'unknown';
}

export function isTransientTelegramError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }

  const candidate = error as ErrorLike;

  if (candidate.name === 'FetchError' || candidate.name === 'AbortError') {
    return true;
  }

  return (
    typeof candidate.code === 'string' &&
    TRANSIENT_NETWORK_CODES.has(candidate.code)
  );
}

export async function withTelegramRetry<T>(
  operation: () => Promise<T>,
  options: { attempts?: number; delayMs?: number } = {}
): Promise<T> {
  const attempts = Math.max(1, options.attempts ?? 2);
  const delayMs = options.delayMs ?? 1500;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      if (attempt >= attempts || !isTransientTelegramError(error)) {
        throw error;
      }

      await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw new Error('Не удалось выполнить запрос Telegram');
}
