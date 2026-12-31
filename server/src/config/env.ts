import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  SERVER_PORT: z.coerce.number().int().positive().default(3000),
  BASE_URL: z.url(),
  BOT_TOKEN: z.string().min(1),
  MONGODB: z.string().min(1),
  YANDEX_MAPS_API_KEY: z.string().default(''),
  YANDEX_GEOCODER_API_KEY: z.string().default(''),
  OPENWEATHER_API_KEY: z.string().default(''),
  PROXY: z.string().default(''),
  VK_AWS_CLOUD_ACCESS_ID: z.string().min(1),
  VK_AWS_CLOUD_SECRET_ID: z.string().min(1),
  VK_AWS_REGION: z.string().min(1).default('ru-msk'),
  VK_AWS_ENDPOINT: z.url().default('https://hb.ru-msk.vkcloud-storage.ru'),
  VK_AWS_ENDPOINT_DOMAIN: z.string().min(1).default('hb.ru-msk.vkcloud-storage.ru'),
  VK_AWS_BUCKET_NAME: z.string().min(1),
  MAX_ANNOUNCEMENTS_PER_DAY: z.coerce.number().int().positive().default(2),
  SHARED_OWM_DAILY_LIMIT: z.coerce.number().int().positive().default(300),
  SHARED_GEOCODER_DAILY_LIMIT: z.coerce.number().int().positive().default(500),
  SHARED_MAPS_DAILY_LIMIT: z.coerce.number().int().positive().default(50),
  KEYS_ENCRYPTION_SECRET: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, 'KEYS_ENCRYPTION_SECRET: нужен 64-символьный hex-ключ'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  throw new Error(`Некорректные переменные окружения:\n${parsed.error.message}`);
}

export const env = parsed.data;
