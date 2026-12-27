import type { TelegramWebAppUser } from '../utils/telegram-init-data.js';

declare global {
  namespace Express {
    interface Request {
      telegramUser?: TelegramWebAppUser;
    }
  }
}

export {};
