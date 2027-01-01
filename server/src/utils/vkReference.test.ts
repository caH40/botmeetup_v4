import { describe, expect, it } from 'vitest';

import { parseVkCommunityReference } from './vkReference.js';

describe('parseVkCommunityReference', () => {
  it.each([
    ['12345678', '12345678'],
    ['-12345678', '12345678'],
    ['club12345678', '12345678'],
    ['public12345678', '12345678'],
    ['https://vk.com/club12345678', '12345678'],
    ['https://vk.com/public12345678?from=search', '12345678'],
    ['vk.com/club12345678', '12345678'],
    ['https://m.vk.com/club12345678', '12345678'],
    ['https://vk.ru/club12345678', '12345678'],
    ['@my_community', 'my_community'],
    ['https://vk.com/my.community', 'my.community'],
  ])('разбирает %s', (input, expected) => {
    expect(parseVkCommunityReference(input)).toBe(expected);
  });

  it.each([
    '',
    '   ',
    'not a group',
    'https://example.com/club12345678',
    'https://vk.com/',
    'https://vk.com/wall-123_456',
    'https://vk.com/club0',
  ])('отклоняет %s', (input) => {
    expect(parseVkCommunityReference(input)).toBeNull();
  });
});
