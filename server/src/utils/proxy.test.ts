import { describe, expect, it } from 'vitest';

import { normalizeProxyUrl } from './proxy.js';

describe('normalizeProxyUrl', () => {
  it('преобразует host:port:login:password в URL', () => {
    expect(normalizeProxyUrl('proxy.example.com:8080:user:pass')).toBe(
      'http://user:pass@proxy.example.com:8080'
    );
  });

  it('оставляет URL без изменений', () => {
    expect(normalizeProxyUrl('http://proxy.example.com:8080')).toBe(
      'http://proxy.example.com:8080'
    );
  });

  it('добавляет схему к host:port', () => {
    expect(normalizeProxyUrl('proxy.example.com:8080')).toBe('http://proxy.example.com:8080');
  });

  it('возвращает null для пустого значения', () => {
    expect(normalizeProxyUrl('')).toBeNull();
    expect(normalizeProxyUrl('   ')).toBeNull();
    expect(normalizeProxyUrl(null)).toBeNull();
  });
});
