import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const VERSION = 'v1';

function getKey(secretHex: string): Buffer {
  const key = Buffer.from(secretHex, 'hex');

  if (key.length !== 32) {
    throw new Error('Ключ шифрования должен быть 32 байта (64 hex-символа)');
  }

  return key;
}

export function encryptSecret(plainText: string, secretHex: string): string {
  const key = getKey(secretHex);
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [VERSION, iv.toString('base64'), tag.toString('base64'), encrypted.toString('base64')].join(
    '.'
  );
}

export function decryptSecret(payload: string, secretHex: string): string {
  const parts = payload.split('.');

  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error('Неверный формат зашифрованного значения');
  }

  const [, ivBase64, tagBase64, dataBase64] = parts;

  if (!ivBase64 || !tagBase64 || !dataBase64) {
    throw new Error('Неверный формат зашифрованного значения');
  }

  const key = getKey(secretHex);
  const iv = Buffer.from(ivBase64, 'base64');
  const tag = Buffer.from(tagBase64, 'base64');
  const data = Buffer.from(dataBase64, 'base64');

  if (iv.length !== IV_LENGTH || tag.length !== TAG_LENGTH) {
    throw new Error('Неверный формат зашифрованного значения');
  }

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);

  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}
