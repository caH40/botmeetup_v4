export type VkUploadServerError = {
  code: number;
  message: string;
};

/**
 * Upload-серверы VK могут отвечать HTTP 200 с JSON-ошибкой
 * `{ error, error_descr }` вместо ожидаемого результата загрузки.
 */
export function parseVkUploadServerError(
  data: unknown
): VkUploadServerError | null {
  let payload = data;

  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload) as unknown;
    } catch {
      return null;
    }
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return null;
  }

  const record = payload as Record<string, unknown>;
  const rawCode = record.error;
  const rawDescription = record.error_descr;

  if (rawCode === undefined && rawDescription === undefined) {
    return null;
  }

  const parsedCode = typeof rawCode === 'number' ? rawCode : Number(rawCode);
  const code = Number.isFinite(parsedCode) ? parsedCode : 0;
  const message =
    typeof rawDescription === 'string' && rawDescription.trim()
      ? rawDescription.trim()
      : 'VK не указал описание ошибки';

  return { code, message };
}
