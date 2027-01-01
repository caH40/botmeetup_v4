import mongoose from 'mongoose';

import { bot } from './bot/index.js';
import { env } from './config/env.js';
import { connectMongo } from './database/mongo.js';
import { startAnnouncementScheduler } from './services/announcementScheduler.js';
import { startVkSyncWorker } from './services/vkSync.js';
import { createApp } from './server/app.js';

async function main(): Promise<void> {
  await connectMongo();

  const app = createApp();
  const server = app.listen(env.SERVER_PORT, () => {
    console.log(`HTTP-сервер слушает порт ${env.SERVER_PORT}`);
  });

  const botInfo = await bot.telegram.getMe();

  console.log(`Бот @${botInfo.username ?? botInfo.id} запущен (long polling)`);

  const launchPromise = bot.launch();
  const stopScheduler = startAnnouncementScheduler();
  const stopVkSync = startVkSyncWorker();

  const shutdown = async (signal: string): Promise<void> => {
    stopScheduler();
    stopVkSync();
    bot.stop(signal);
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await mongoose.disconnect();
  };

  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));

  await launchPromise;
}

main().catch((error: unknown) => {
  console.error('Ошибка запуска:', error instanceof Error ? error.name : 'unknown');
  process.exit(1);
});
