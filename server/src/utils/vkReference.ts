const VK_HOSTS = new Set([
  'vk.com',
  'www.vk.com',
  'm.vk.com',
  'vk.ru',
  'www.vk.ru',
  'm.vk.ru',
]);

function parseCommunityPart(part: string): string | null {
  const value = decodeURIComponent(part).trim().replace(/^@/, '');
  const numeric = /^(?:club|public)(\d+)$/i.exec(value) ?? /^-?(\d+)$/.exec(value);

  if (numeric) {
    const id = Number(numeric[1]);

    return Number.isSafeInteger(id) && id > 0 ? String(id) : null;
  }

  return /^[A-Za-z][A-Za-z0-9_.]{1,99}$/.test(value) ? value : null;
}

/**
 * Принимает числовой ID, короткое имя, club/public-ссылку или URL сообщества VK.
 * Возвращает значение для параметра group_id методов VK API.
 */
export function parseVkCommunityReference(input: string): string | null {
  let value = input.trim();

  if (!value) {
    return null;
  }

  if (
    !/^[a-z][a-z\d+.-]*:\/\//i.test(value) &&
    /(?:^|\.)vk\.(?:com|ru)(?:\/|$)/i.test(value)
  ) {
    value = `https://${value}`;
  }

  if (/^[a-z][a-z\d+.-]*:\/\//i.test(value)) {
    let url: URL;

    try {
      url = new URL(value);
    } catch {
      return null;
    }

    if (!VK_HOSTS.has(url.hostname.toLowerCase())) {
      return null;
    }

    const firstSegment = url.pathname.split('/').filter(Boolean)[0];

    return firstSegment ? parseCommunityPart(firstSegment) : null;
  }

  return parseCommunityPart(value);
}
