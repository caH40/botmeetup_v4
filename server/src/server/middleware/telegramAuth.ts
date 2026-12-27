import type { NextFunction, Request, Response } from 'express';

import { env } from '../../config/env.js';
import { upsertTelegramUser } from '../../services/users.js';
import { HttpError } from '../../utils/http.js';
import { validateInitData } from '../../utils/telegram-init-data.js';

export async function telegramAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authorization = req.header('authorization');

    if (!authorization?.startsWith('tma ')) {
      throw new HttpError(401, 'Требуется авторизация Telegram');
    }

    const initData = authorization.slice(4).trim();
    const validated = validateInitData(initData, env.BOT_TOKEN);

    if (!validated) {
      throw new HttpError(
        401,
        'Данные Telegram недействительны или устарели. Откройте мини-приложение заново.'
      );
    }

    req.telegramUser = validated.user;
    await upsertTelegramUser(validated.user);

    next();
  } catch (error) {
    next(error);
  }
}
