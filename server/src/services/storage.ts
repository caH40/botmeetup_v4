import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

import { env } from '../config/env.js';

export const DRAFT_CACHE_CONTROL = 'private, no-store';
export const PUBLIC_CACHE_CONTROL = 'public, max-age=31536000, immutable';

const s3 = new S3Client({
  region: env.VK_AWS_REGION,
  endpoint: env.VK_AWS_ENDPOINT,
  forcePathStyle: false,
  credentials: {
    accessKeyId: env.VK_AWS_CLOUD_ACCESS_ID,
    secretAccessKey: env.VK_AWS_CLOUD_SECRET_ID,
  },
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
});

export type PutStorageObjectArgs = {
  key: string;
  body: Buffer;
  contentType: string;
  cacheControl: string;
};

export async function putStorageObject(args: PutStorageObjectArgs): Promise<void> {
  await s3.send(
    new PutObjectCommand({
      Bucket: env.VK_AWS_BUCKET_NAME,
      Key: args.key,
      Body: args.body,
      ContentType: args.contentType,
      CacheControl: args.cacheControl,
      ContentLength: args.body.length,
    })
  );
}

export async function getStorageObject(key: string): Promise<Buffer> {
  const response = await s3.send(
    new GetObjectCommand({
      Bucket: env.VK_AWS_BUCKET_NAME,
      Key: key,
    })
  );

  if (!response.Body) {
    throw new Error(`Пустой ответ VK Object Storage для ключа ${key}`);
  }

  return Buffer.from(await response.Body.transformToByteArray());
}

export async function deleteStorageObject(key: string): Promise<void> {
  await s3.send(
    new DeleteObjectCommand({
      Bucket: env.VK_AWS_BUCKET_NAME,
      Key: key,
    })
  );
}

export async function copyStorageObject(args: {
  sourceKey: string;
  destinationKey: string;
  contentType: string;
  cacheControl: string;
}): Promise<void> {
  const body = await getStorageObject(args.sourceKey);

  await putStorageObject({
    key: args.destinationKey,
    body,
    contentType: args.contentType,
    cacheControl: args.cacheControl,
  });
}

export function buildPublicStorageUrl(key: string): string {
  const domain = env.VK_AWS_ENDPOINT_DOMAIN
    .replace(/^https?:\/\//, '')
    .replace(/\/+$/, '');
  const encodedKey = key.split('/').map(encodeURIComponent).join('/');

  return `https://${env.VK_AWS_BUCKET_NAME}.${domain}/${encodedKey}`;
}
