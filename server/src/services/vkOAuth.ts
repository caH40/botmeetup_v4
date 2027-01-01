import { createHash, randomBytes } from 'node:crypto';
import { isAxiosError } from 'axios';
import type { Types } from 'mongoose';

import { env } from '../config/env.js';
import { VkOAuthStateModel, type VkOAuthState } from '../models/VkOAuthState.js';
import { encryptSecret } from '../utils/secrets.js';
import { vkHttp } from './vkApi.js';

export type VkOAuthTokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  user_id?: number;
  scope?: string;
  state?: string;
};

export class VkOAuthError extends Error {
  readonly retryable: boolean;

  constructor(message: string, retryable: boolean) {
    super(message);
    this.name = 'VkOAuthError';
    this.retryable = retryable;
  }
}

type VkOAuthStateLean = VkOAuthState & { _id: Types.ObjectId };

export function isVkOAuthConfigured(): boolean {
  return Boolean(env.VK_CLIENT_ID);
}

export function getVkOAuthRedirectUri(): string {
  return (
    env.VK_REDIRECT_URI ||
    `${env.BASE_URL.replace(/\/+$/, '')}/api/vk/oauth/callback`
  );
}

export function getVkOAuthScope(): string {
  return env.VK_OAUTH_SCOPE || 'wall photos groups docs';
}

function hashState(state: string): string {
  return createHash('sha256').update(state).digest('hex');
}

export async function createVkAuthorizationUrl(args: {
  communityId: Types.ObjectId | string;
  telegramUserId: number;
  vkCommunityRef: string;
}): Promise<string> {
  if (!isVkOAuthConfigured()) {
    throw new Error('VK OAuth не настроен');
  }

  const state = randomBytes(32).toString('base64url');
  const codeVerifier = randomBytes(48).toString('base64url');
  const codeChallenge = createHash('sha256')
    .update(codeVerifier)
    .digest('base64url');
  const redirectUri = getVkOAuthRedirectUri();

  await VkOAuthStateModel.deleteMany({
    communityId: args.communityId,
    telegramUserId: args.telegramUserId,
  });
  await VkOAuthStateModel.create({
    stateHash: hashState(state),
    communityId: args.communityId,
    telegramUserId: args.telegramUserId,
    vkCommunityRef: args.vkCommunityRef,
    codeVerifierEnc: encryptSecret(
      codeVerifier,
      env.KEYS_ENCRYPTION_SECRET
    ),
    redirectUri,
    expiresAt: new Date(Date.now() + 10 * 60_000),
  });

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: env.VK_CLIENT_ID,
    redirect_uri: redirectUri,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    scope: getVkOAuthScope(),
    lang_id: '0',
    scheme: 'light',
  });

  return `https://id.vk.ru/authorize?${params.toString()}`;
}

export async function consumeVkOAuthState(
  state: string
): Promise<VkOAuthStateLean | null> {
  if (!state) {
    return null;
  }

  return VkOAuthStateModel.findOneAndDelete({
    stateHash: hashState(state),
    expiresAt: { $gt: new Date() },
  }).lean<VkOAuthStateLean>();
}

type VkOAuthErrorPayload = {
  error?: string;
  error_description?: string;
};

async function requestVkTokens(
  params: Record<string, string>
): Promise<VkOAuthTokenResponse> {
  const body = new URLSearchParams(params);
  const response = await vkHttp.post<VkOAuthTokenResponse & VkOAuthErrorPayload>(
    'https://id.vk.ru/oauth2/auth',
    body,
    {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      validateStatus: () => true,
    }
  );
  const data = response.data;

  if (
    response.status < 400 &&
    data &&
    typeof data.access_token === 'string' &&
    data.access_token.length > 0
  ) {
    return data;
  }

  const description =
    (typeof data?.error_description === 'string' && data.error_description) ||
    (typeof data?.error === 'string' && data.error) ||
    `VK ID вернул ошибку (HTTP ${response.status})`;
  const retryable = response.status === 429 || response.status >= 500;

  throw new VkOAuthError(description, retryable);
}

function withServiceToken(params: Record<string, string>): Record<string, string> {
  return env.VK_SERVICE_TOKEN
    ? { ...params, service_token: env.VK_SERVICE_TOKEN }
    : params;
}

export async function exchangeVkOAuthCode(args: {
  code: string;
  codeVerifier: string;
  deviceId: string;
  redirectUri: string;
  state: string;
}): Promise<VkOAuthTokenResponse> {
  return requestVkTokens(
    withServiceToken({
      grant_type: 'authorization_code',
      code: args.code,
      code_verifier: args.codeVerifier,
      client_id: env.VK_CLIENT_ID,
      device_id: args.deviceId,
      redirect_uri: args.redirectUri,
      state: args.state,
    })
  );
}

export async function refreshVkOAuthToken(args: {
  refreshToken: string;
  deviceId: string;
}): Promise<VkOAuthTokenResponse> {
  return requestVkTokens(
    withServiceToken({
      grant_type: 'refresh_token',
      refresh_token: args.refreshToken,
      client_id: env.VK_CLIENT_ID,
      device_id: args.deviceId,
      state: randomBytes(32).toString('base64url'),
    })
  );
}

export function isVkOAuthRetryableError(error: unknown): boolean {
  if (error instanceof VkOAuthError) {
    return error.retryable;
  }

  if (isAxiosError(error)) {
    return (
      !error.response ||
      error.response.status === 429 ||
      error.response.status >= 500
    );
  }

  return false;
}

export function vkTokenExpiresAt(expiresIn: unknown): Date | null {
  const seconds = Number(expiresIn);

  return Number.isFinite(seconds) && seconds > 0
    ? new Date(Date.now() + seconds * 1_000)
    : null;
}
