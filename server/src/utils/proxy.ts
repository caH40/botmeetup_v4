/**
 * Приводит значение PROXY из .env к URL-форме.
 * Поддерживает `http://...`, `host:port` и `host:port:login:password`
 * (частый формат прокси-провайдеров).
 */
export function normalizeProxyUrl(raw?: string | null): string | null {
  const value = raw?.trim();

  if (!value) {
    return null;
  }

  if (value.includes('://')) {
    return value;
  }

  const parts = value.split(':');

  if (parts.length === 4) {
    const [host, port, username, password] = parts;

    return `http://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${host}:${port}`;
  }

  return `http://${value}`;
}
