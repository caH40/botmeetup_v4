import { HttpsProxyAgent } from 'https-proxy-agent';
import { Telegraf } from 'telegraf';

import { env } from '../config/env.js';
import { normalizeProxyUrl } from '../utils/proxy.js';

const proxyUrl = normalizeProxyUrl(env.PROXY);
const agent = proxyUrl ? new HttpsProxyAgent(proxyUrl) : undefined;

export const bot = new Telegraf(env.BOT_TOKEN, agent ? { telegram: { agent } } : undefined);
