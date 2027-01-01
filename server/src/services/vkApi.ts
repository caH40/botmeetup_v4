import axios, { isAxiosError, type AxiosInstance } from 'axios';
import FormData from 'form-data';
import { HttpsProxyAgent } from 'https-proxy-agent';

import { env } from '../config/env.js';
import { normalizeProxyUrl } from '../utils/proxy.js';
import { parseVkUploadServerError } from './vkUploadError.js';

const NON_RETRYABLE_CODES = new Set([
  2, 3, 4, 5, 7, 14, 15, 17, 27, 100, 104, 210, 214, 222, 224, 260, 13000,
]);

export class VkApiError extends Error {
  readonly code: number;
  readonly retryable: boolean;

  constructor(code: number, message: string, retryable: boolean) {
    super(message);
    this.name = 'VkApiError';
    this.code = code;
    this.retryable = retryable;
  }
}

export function isVkRetryableError(error: unknown): boolean {
  if (error instanceof VkApiError) {
    return error.retryable;
  }

  if (isAxiosError(error)) {
    return (
      !error.response ||
      error.response.status === 429 ||
      error.response.status >= 500
    );
  }

  return true;
}

function createVkHttpClient(): AxiosInstance {
  const proxyUrl = normalizeProxyUrl(env.VK_PROXY);
  const agent = proxyUrl ? new HttpsProxyAgent(proxyUrl) : undefined;

  return axios.create({
    proxy: false,
    timeout: 60_000,
    ...(agent ? { httpsAgent: agent } : {}),
  });
}

export const vkHttp = createVkHttpClient();

type VkRequestValue = string | number | boolean | undefined | null;

type VkApiResponse<T> = {
  response?: T;
  error?: {
    error_code?: number;
    error_msg?: string;
    error_text?: string;
  };
};

function isRetryableVkCode(code: number): boolean {
  return !NON_RETRYABLE_CODES.has(code);
}

function createVkUploadError(
  status: number,
  data: unknown,
  attachment: string
): VkApiError {
  const vkError = parseVkUploadServerError(data);

  if (vkError) {
    return new VkApiError(
      vkError.code,
      `VK не принял загружаемый ${attachment}: ${vkError.message}`,
      vkError.code === 0
        ? status === 429 || status >= 500
        : isRetryableVkCode(vkError.code)
    );
  }

  return new VkApiError(
    status >= 400 ? status : 0,
    `Не удалось загрузить ${attachment} в VK`,
    status === 429 || status >= 500
  );
}

export async function vkCall<T>(
  method: string,
  params: Record<string, VkRequestValue>,
  accessToken: string
): Promise<T> {
  const body = new URLSearchParams();
  body.set('access_token', accessToken);
  body.set('v', env.VK_API_VERSION);

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) {
      body.set(key, String(value));
    }
  }

  const response = await vkHttp.post<VkApiResponse<T>>(
    `https://api.vk.com/method/${method}`,
    body,
    {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      validateStatus: () => true,
    }
  );
  const data = response.data;

  if (data?.error) {
    const code = Number(data.error.error_code ?? 0);
    const message =
      data.error.error_msg || data.error.error_text || 'VK API вернул ошибку';
    throw new VkApiError(code, message, isRetryableVkCode(code));
  }

  if (response.status >= 400 || !data || !('response' in data)) {
    throw new VkApiError(
      response.status,
      `VK API вернул некорректный ответ (HTTP ${response.status})`,
      response.status === 429 || response.status >= 500
    );
  }

  return data.response as T;
}

export type VkGroupInfo = {
  id: number;
  name?: string;
};

type VkGroupsGetResponse = {
  count?: number;
  items?: Array<number | VkGroupInfo>;
};

export async function vkGetAdminGroupIds(accessToken: string): Promise<number[]> {
  const ids = new Set<number>();

  for (let offset = 0; offset < 10_000; offset += 1_000) {
    const data = await vkCall<VkGroupsGetResponse>(
      'groups.get',
      {
        filter: 'admin',
        extended: 0,
        count: 1_000,
        offset,
      },
      accessToken
    );
    const items = Array.isArray(data.items) ? data.items : [];

    for (const item of items) {
      const id = typeof item === 'number' ? item : Number(item.id);

      if (Number.isSafeInteger(id) && id > 0) {
        ids.add(id);
      }
    }

    if (items.length < 1_000 || offset + items.length >= (data.count ?? 0)) {
      break;
    }
  }

  return [...ids];
}

type VkGroupByIdResponse =
  | VkGroupInfo[]
  | {
      groups?: VkGroupInfo[];
    };

export async function vkGetGroup(
  accessToken: string,
  groupReference: string
): Promise<VkGroupInfo | null> {
  const data = await vkCall<VkGroupByIdResponse>(
    'groups.getById',
    { group_id: groupReference, fields: 'name' },
    accessToken
  );
  const groups = Array.isArray(data) ? data : (data.groups ?? []);
  const group = groups[0];
  const id = group ? Number(group.id) : NaN;

  if (!Number.isSafeInteger(id) || id <= 0) {
    return null;
  }

  return {
    id,
    name: typeof group?.name === 'string' ? group.name : undefined,
  };
}

type VkWallUploadInfo = {
  upload_url?: string;
};

type VkUploadedPhoto = {
  server?: number | string;
  photo?: string;
  hash?: string;
};

type VkSavedPhoto = {
  id?: number;
  owner_id?: number;
};

export async function vkUploadWallPhoto(
  accessToken: string,
  groupId: number,
  photo: Buffer,
  options: { filename?: string; contentType?: string } = {}
): Promise<string> {
  const uploadInfo = await vkCall<VkWallUploadInfo>(
    'photos.getWallUploadServer',
    { group_id: Math.abs(groupId) },
    accessToken
  );

  if (!uploadInfo?.upload_url) {
    throw new VkApiError(0, 'VK не вернул адрес загрузки фото', false);
  }

  const form = new FormData();
  form.append('photo', photo, {
    filename: options.filename ?? 'photo.jpg',
    contentType: options.contentType ?? 'image/jpeg',
  });
  const formLength = form.getLengthSync();

  const uploadResponse = await vkHttp.post<VkUploadedPhoto>(
    uploadInfo.upload_url,
    form,
    {
      // VK upload принимает этот multipart только с явным Content-Length:
      // без него отвечает HTTP 200, но с пустым полем photo.
      headers: { ...form.getHeaders(), 'Content-Length': formLength },
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
      validateStatus: () => true,
    }
  );
  const uploaded = uploadResponse.data;

  if (
    uploadResponse.status >= 400 ||
    !uploaded ||
    !uploaded.photo ||
    uploaded.server === undefined ||
    !uploaded.hash
  ) {
    const uploadError = createVkUploadError(
      uploadResponse.status,
      uploaded,
      'фото'
    );
    console.error(
      'VK не принял загружаемое фото:',
      uploadResponse.status,
      uploadResponse.headers['content-type'],
      uploadError.message
    );
    throw uploadError;
  }

  const saved = await vkCall<VkSavedPhoto[]>(
    'photos.saveWallPhoto',
    {
      group_id: Math.abs(groupId),
      photo: uploaded.photo,
      server: uploaded.server,
      hash: uploaded.hash,
    },
    accessToken
  );
  const savedPhoto = Array.isArray(saved) ? saved[0] : undefined;
  const mediaId = Number(savedPhoto?.id);
  const ownerId = Number(savedPhoto?.owner_id);

  if (!Number.isSafeInteger(mediaId) || !Number.isSafeInteger(ownerId)) {
    throw new VkApiError(0, 'VK не вернул сохранённое фото', false);
  }

  return `photo${ownerId}_${mediaId}`;
}

type VkUploadedDocument = {
  file?: string;
};

type VkSavedDocument = {
  id?: number;
  owner_id?: number;
};

type VkDocsSaveResponse =
  | {
      type?: string;
      doc?: VkSavedDocument;
    }
  | Array<{
      type?: string;
      doc?: VkSavedDocument;
    }>;

export async function vkUploadWallDocument(
  accessToken: string,
  groupId: number,
  document: Buffer,
  filename: string,
  title: string
): Promise<string> {
  const uploadInfo = await vkCall<VkWallUploadInfo>(
    'docs.getWallUploadServer',
    { group_id: Math.abs(groupId) },
    accessToken
  );

  if (!uploadInfo?.upload_url) {
    throw new VkApiError(0, 'VK не вернул адрес загрузки документа', false);
  }

  const form = new FormData();
  form.append('file', document, {
    filename,
    contentType: 'application/gpx+xml',
  });
  const formLength = form.getLengthSync();
  const uploadResponse = await vkHttp.post<VkUploadedDocument>(
    uploadInfo.upload_url,
    form,
    {
      headers: { ...form.getHeaders(), 'Content-Length': formLength },
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
      validateStatus: () => true,
    }
  );
  const uploaded = uploadResponse.data;

  if (uploadResponse.status >= 400 || !uploaded?.file) {
    const uploadError = createVkUploadError(
      uploadResponse.status,
      uploaded,
      'документ'
    );
    console.error(
      'VK не принял загружаемый документ:',
      uploadResponse.status,
      uploadResponse.headers['content-type'],
      uploadError.message
    );
    throw uploadError;
  }

  const saved = await vkCall<VkDocsSaveResponse>(
    'docs.save',
    { file: uploaded.file, title },
    accessToken
  );
  const response = Array.isArray(saved) ? saved[0] : saved;
  const doc = response?.doc;
  const docId = Number(doc?.id);
  const ownerId = Number(doc?.owner_id);

  if (!Number.isSafeInteger(docId) || !Number.isSafeInteger(ownerId)) {
    throw new VkApiError(0, 'VK не вернул сохранённый документ', false);
  }

  return `doc${ownerId}_${docId}`;
}

export async function vkWallPost(
  accessToken: string,
  groupId: number,
  message: string,
  attachments: string,
  guid: string
): Promise<number> {
  const data = await vkCall<{ post_id?: number }>(
    'wall.post',
    {
      owner_id: -Math.abs(groupId),
      from_group: 1,
      message,
      attachments,
      guid,
    },
    accessToken
  );
  const postId = Number(data?.post_id);

  if (!Number.isSafeInteger(postId) || postId <= 0) {
    throw new VkApiError(0, 'VK не вернул идентификатор записи', false);
  }

  return postId;
}

export async function vkWallEdit(
  accessToken: string,
  groupId: number,
  postId: number,
  message: string,
  attachments: string
): Promise<void> {
  await vkCall('wall.edit', {
    owner_id: -Math.abs(groupId),
    post_id: postId,
    message,
    attachments,
  }, accessToken);
}

export async function vkWallDelete(
  accessToken: string,
  groupId: number,
  postId: number
): Promise<void> {
  await vkCall('wall.delete', {
    owner_id: -Math.abs(groupId),
    post_id: postId,
  }, accessToken);
}
