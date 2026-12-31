export function toBuffer(value: unknown): Buffer {
  if (Buffer.isBuffer(value)) {
    return value;
  }

  if (value && typeof value === 'object') {
    const nested = (value as { buffer?: unknown }).buffer;

    if (Buffer.isBuffer(nested)) {
      return Buffer.from(nested);
    }

    if (nested instanceof Uint8Array) {
      return Buffer.from(nested);
    }
  }

  return Buffer.from(value as Uint8Array);
}
