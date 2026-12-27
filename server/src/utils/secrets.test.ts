import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { decryptSecret, encryptSecret } from './secrets.js';

const SECRET = randomBytes(32).toString('hex');

describe('secrets', () => {
  it('шифрует и расшифровывает значение', () => {
    const plain = '1234567890abcdef';
    const encrypted = encryptSecret(plain, SECRET);

    expect(encrypted).not.toContain(plain);
    expect(decryptSecret(encrypted, SECRET)).toBe(plain);
  });

  it('даёт разные шифртексты для одного значения', () => {
    expect(encryptSecret('same', SECRET)).not.toBe(encryptSecret('same', SECRET));
  });

  it('не принимает повреждённое значение', () => {
    expect(() => decryptSecret('v1.broken', SECRET)).toThrow();
  });

  it('требует 32-байтный ключ', () => {
    expect(() => encryptSecret('value', 'abcd')).toThrow();
  });
});
