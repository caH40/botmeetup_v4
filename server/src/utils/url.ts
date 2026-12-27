import { env } from '../config/env.js';

/**
 * Публичный URL приложения (mini-app) на основе BASE_URL.
 * Например: buildPublicUrl('/mini-app/settings', { community: id }).
 */
export function buildPublicUrl(
  path: string,
  query?: Record<string, string | undefined>
): string {
  const base = env.BASE_URL.replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const searchParams = new URLSearchParams();

  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) {
      searchParams.set(key, value);
    }
  }

  const search = searchParams.toString();

  return `${base}${normalizedPath}${search ? `?${search}` : ''}`;
}
