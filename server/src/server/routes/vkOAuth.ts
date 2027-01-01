import { Router, type Request, type Response } from 'express';

import { CommunityModel, type Community } from '../../models/Community.js';
import { checkCommunityChannelOwner } from '../../services/communityAccess.js';
import {
  consumeVkOAuthState,
  exchangeVkOAuthCode,
} from '../../services/vkOAuth.js';
import { saveVkConnection } from '../../services/vkTargets.js';
import { vkGetAdminGroupIds, vkGetGroup } from '../../services/vkApi.js';
import { env } from '../../config/env.js';
import type { Types } from 'mongoose';
import { escapeHtml } from '../../utils/html.js';
import { decryptSecret } from '../../utils/secrets.js';

export const vkOAuthRouter = Router();

type CallbackParams = {
  code?: string;
  state?: string;
  deviceId?: string;
  error?: string;
  errorDescription?: string;
};

function asQueryString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function getCallbackParams(req: Request): CallbackParams {
  const query = req.query as Record<string, unknown>;
  const params: CallbackParams = {
    code: asQueryString(query.code),
    state: asQueryString(query.state),
    deviceId: asQueryString(query.device_id),
    error: asQueryString(query.error),
    errorDescription:
      asQueryString(query.error_description) ?? asQueryString(query.error_reason),
  };

  const payload = asQueryString(query.payload);

  if (payload && (!params.code || !params.state)) {
    try {
      const parsed = JSON.parse(payload) as Record<string, unknown>;
      params.code ??= asQueryString(parsed.code);
      params.state ??= asQueryString(parsed.state);
      params.deviceId ??= asQueryString(parsed.device_id);
    } catch {
      // Некорректный payload обрабатывается ниже как отсутствие параметров.
    }
  }

  return params;
}

function resultPage(args: {
  title: string;
  message: string;
  ok: boolean;
}): string {
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(args.title)}</title>
<style>
body{margin:0;padding:24px;background:#f5f5f7;color:#111;font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
main{max-width:520px;margin:12vh auto;padding:24px;border-radius:18px;background:#fff;box-shadow:0 4px 22px rgba(0,0,0,.08)}
h1{margin:0 0 12px;font-size:22px;color:${args.ok ? '#1f7a35' : '#b3261e'}}
p{margin:0}
</style>
</head>
<body><main><h1>${escapeHtml(args.title)}</h1><p>${escapeHtml(args.message)}</p></main></body>
</html>`;
}

function sendResult(
  res: Response,
  status: number,
  args: { title: string; message: string; ok: boolean }
): void {
  res
    .status(status)
    .type('html')
    .send(resultPage(args));
}

async function recheckCommunityOwner(
  communityId: Types.ObjectId,
  telegramUserId: number
): Promise<Community | null> {
  const community = await CommunityModel.findOne({
    _id: communityId,
    ownerTelegramId: telegramUserId,
    isActive: true,
  }).lean();

  if (!community) {
    return null;
  }

  const access = await checkCommunityChannelOwner(community, telegramUserId);

  return access === 'ok' ? community : null;
}

vkOAuthRouter.get('/oauth/callback', async (req, res) => {
  try {
    const params = getCallbackParams(req);

    if (params.error) {
      sendResult(res, 400, {
        title: 'Не удалось подключить VK',
        message: params.errorDescription || params.error,
        ok: false,
      });
      return;
    }

    if (!params.code || !params.state || !params.deviceId) {
      sendResult(res, 400, {
        title: 'Не удалось подключить VK',
        message: 'VK не передал необходимые данные авторизации. Попробуйте подключить VK ещё раз.',
        ok: false,
      });
      return;
    }

    const savedState = await consumeVkOAuthState(params.state);

    if (!savedState) {
      sendResult(res, 400, {
        title: 'Не удалось подключить VK',
        message: 'Ссылка авторизации устарела. Вернитесь в настройки и попробуйте снова.',
        ok: false,
      });
      return;
    }

    const codeVerifier = decryptSecret(
      savedState.codeVerifierEnc,
      env.KEYS_ENCRYPTION_SECRET
    );
    const token = await exchangeVkOAuthCode({
      code: params.code,
      codeVerifier,
      deviceId: params.deviceId,
      redirectUri: savedState.redirectUri,
      state: params.state,
    });

    if (token.state && token.state !== params.state) {
      throw new Error('VK ID вернул неожиданное состояние авторизации');
    }

    const vkUserId = Number(token.user_id);

    if (!Number.isSafeInteger(vkUserId) || vkUserId <= 0) {
      throw new Error('VK ID не вернул идентификатор пользователя');
    }

    const group = await vkGetGroup(token.access_token, savedState.vkCommunityRef);

    if (!group) {
      throw new Error('VK-сообщество не найдено. Проверьте ссылку и попробуйте снова.');
    }

    const adminGroupIds = await vkGetAdminGroupIds(token.access_token);

    if (!adminGroupIds.includes(group.id)) {
      throw new Error(
        'Вы должны быть администратором этого VK-сообщества, чтобы подключить его.'
      );
    }

    const community = await recheckCommunityOwner(
      savedState.communityId,
      savedState.telegramUserId
    );

    if (!community) {
      throw new Error(
        'Не удалось подтвердить права владельца Telegram-канала. Откройте настройки из бота заново.'
      );
    }

    await saveVkConnection({
      communityId: savedState.communityId,
      groupId: group.id,
      groupName: group.name ?? null,
      vkUserId,
      token,
      deviceId: params.deviceId,
    });

    const resultUrl = new URL(
      `${env.BASE_URL.replace(/\/+$/, '')}/api/vk/oauth/result`
    );
    resultUrl.searchParams.set('status', 'ok');
    res.redirect(302, resultUrl.toString());
  } catch (error) {
    console.error(
      'Ошибка подключения VK:',
      error instanceof Error ? error.message : 'unknown'
    );

    sendResult(res, 400, {
      title: 'Не удалось подключить VK',
      message:
        error instanceof Error
          ? error.message
          : 'Не удалось завершить подключение VK. Попробуйте ещё раз.',
      ok: false,
    });
  }
});

vkOAuthRouter.get('/oauth/result', (req, res) => {
  if (req.query.status === 'ok') {
    sendResult(res, 200, {
      title: 'VK подключён',
      message:
        'Вернитесь в Telegram, откройте настройки сообщества и при необходимости нажмите «Проверить статус». Синхронизация уже включена.',
      ok: true,
    });
    return;
  }

  sendResult(res, 400, {
    title: 'Не удалось подключить VK',
    message: 'Вернитесь в настройки сообщества и попробуйте подключить VK ещё раз.',
    ok: false,
  });
});
