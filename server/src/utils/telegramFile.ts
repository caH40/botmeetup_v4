import axios from 'axios';
import { HttpsProxyAgent } from 'https-proxy-agent';

import { env } from '../config/env.js';
import { normalizeProxyUrl } from './proxy.js';

const proxyUrl = normalizeProxyUrl(env.PROXY);
const agent = proxyUrl ? new HttpsProxyAgent(proxyUrl) : undefined;

export async function downloadTelegramFile(
  getFileLink: (fileId: string) => Promise<URL>,
  fileId: string,
  maxBytes: number
): Promise<Buffer> {
  const link = await getFileLink(fileId);
  const response = await axios.get<ArrayBuffer>(link.toString(), {
    responseType: 'arraybuffer',
    timeout: 30_000,
    maxContentLength: maxBytes,
    maxBodyLength: maxBytes,
    httpsAgent: agent,
  });
  const buffer = Buffer.from(response.data);

  if (buffer.length > maxBytes) {
    throw new Error('Файл Telegram слишком большой');
  }

  return buffer;
}
