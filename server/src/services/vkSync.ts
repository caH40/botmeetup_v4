import { createHash } from 'node:crypto';
import type { Types } from 'mongoose';

import { AnnouncementModel } from '../models/Announcement.js';
import { CommunityModel } from '../models/Community.js';
import { PlaceModel } from '../models/Place.js';
import { TrackModel } from '../models/Track.js';
import { VkPublicationModel } from '../models/VkPublication.js';
import { VkSyncJobModel, type VkSyncJob } from '../models/VkSyncJob.js';
import { VkTargetModel } from '../models/VkTarget.js';
import { buildPublicUrl } from '../utils/url.js';
import type { AnnouncementLean } from './announcementViews.js';
import { notifyVkRepostError } from './repostErrorNotifications.js';
import { getStorageObject } from './storage.js';
import { buildVkAnnouncementText } from './vkAnnouncementText.js';
import {
  VkApiError,
  isVkRetryableError,
  vkUploadWallDocument,
  vkUploadWallPhoto,
  vkWallDelete,
  vkWallEdit,
  vkWallPost,
} from './vkApi.js';
import {
  VkReauthRequiredError,
  getVkAccessToken,
  markVkTargetNeedsReconnect,
  type VkTargetLean,
} from './vkTargets.js';

const WORKER_INTERVAL_MS = 5_000;
const JOBS_PER_TICK = 10;
const MAX_ATTEMPTS = 8;

type VkSyncJobLean = VkSyncJob & { _id: Types.ObjectId };

function logError(prefix: string, error: unknown): void {
  const description =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'unknown';

  console.error(prefix, description);
}

function describeError(error: unknown): string {
  if (error instanceof VkApiError) {
    return `VK ${error.code}: ${error.message}`.slice(0, 500);
  }

  if (error instanceof Error) {
    return error.message.slice(0, 500);
  }

  return 'Неизвестная ошибка VK';
}

function retryDelay(attempts: number): number {
  return Math.min(60 * 60_000, 5_000 * 2 ** Math.min(attempts, 8));
}

function isOptionalAttachmentError(error: unknown): boolean {
  return error instanceof VkApiError && (error.code === 15 || error.code === 100);
}

function postGuid(job: VkSyncJobLean): string {
  return createHash('sha1')
    .update(`${String(job.targetId)}:${String(job.announcementId)}`)
    .digest('hex');
}

export async function enqueueVkSyncForAnnouncement(
  announcementId: Types.ObjectId | string,
  action: 'upsert' | 'delete'
): Promise<void> {
  try {
    const announcement = await AnnouncementModel.findById(announcementId)
      .select('communityId')
      .lean();

    if (!announcement) {
      return;
    }

    const targets = await VkTargetModel.find({
      communityId: announcement.communityId,
    })
      .select('_id')
      .lean();

    if (!targets.length) {
      return;
    }

    for (const target of targets) {
      await VkSyncJobModel.updateOne(
        { announcementId: announcement._id, targetId: target._id },
        {
          $set: {
            communityId: announcement.communityId,
            action,
            status: 'pending',
            attempts: 0,
            nextAttemptAt: new Date(),
            lastError: null,
          },
          $inc: { revision: 1 },
        },
        { upsert: true }
      );
    }
  } catch (error) {
    logError('Не удалось поставить объявление в очередь VK:', error);
  }
}

async function deleteVkPublication(
  accessToken: string,
  target: VkTargetLean,
  announcementId: Types.ObjectId
): Promise<void> {
  const publication = await VkPublicationModel.findOne({
    announcementId,
    targetId: target._id,
  }).lean();

  if (!publication) {
    return;
  }

  try {
    await vkWallDelete(accessToken, target.vkGroupId, publication.vkPostId);
  } catch (error) {
    if (!(error instanceof VkApiError && error.code === 104)) {
      throw error;
    }
  }

  await VkPublicationModel.deleteOne({ _id: publication._id });
}

async function upsertVkPublication(
  accessToken: string,
  target: VkTargetLean,
  job: VkSyncJobLean
): Promise<void> {
  const announcement = await AnnouncementModel.findById(job.announcementId)
    .lean<AnnouncementLean>();

  if (!announcement || announcement.status === 'deleted') {
    await deleteVkPublication(accessToken, target, job.announcementId);
    return;
  }

  const startPlace = await PlaceModel.findById(announcement.startPlaceId).lean();

  if (!startPlace) {
    throw new Error('Не найдено место старта объявления');
  }

  const community = await CommunityModel.findById(announcement.communityId)
    .select('channelUsername')
    .lean();
  const channelUsername = community?.channelUsername?.replace(/^@/, '');
  const track = announcement.trackId
    ? await TrackModel.findById(announcement.trackId)
        .select('token fileName gpxKey imageKey')
        .lean()
    : null;
  const trackUrl = track?.token ? buildPublicUrl(`/track/${track.token}`) : null;
  const message = buildVkAnnouncementText({
    activityType: announcement.activityType ?? null,
    startAt: announcement.startAt,
    timezone: announcement.timezone,
    description: announcement.description ?? null,
    distance: announcement.distance,
    speed: announcement.speed,
    cancelled: announcement.status === 'cancelled',
    startPlace,
    trackUrl,
    weather: announcement.weather,
    telegramPostUrl: channelUsername
      ? `https://t.me/${encodeURIComponent(channelUsername)}/${announcement.channelMessageId}`
      : null,
  });
  const photoStorageKey =
    announcement.status === 'cancelled'
      ? announcement.cancelledPhotoKey ?? announcement.photoKey
      : announcement.photoKey;
  const publication = await VkPublicationModel.findOne({
    announcementId: announcement._id,
    targetId: target._id,
  }).lean();
  let photoAttachment =
    publication?.vkPhotoStorageKey === photoStorageKey
      ? publication.vkPhotoAttachment
      : null;

  if (!photoAttachment) {
    const photo = await getStorageObject(photoStorageKey);
    photoAttachment = await vkUploadWallPhoto(
      accessToken,
      target.vkGroupId,
      photo
    );
  }

  let mapPhotoAttachment =
    track?.imageKey && publication?.vkMapPhotoStorageKey === track.imageKey
      ? (publication.vkMapPhotoAttachment ?? null)
      : null;

  if (track?.imageKey && !mapPhotoAttachment) {
    try {
      const mapPhoto = await getStorageObject(track.imageKey);
      mapPhotoAttachment = await vkUploadWallPhoto(
        accessToken,
        target.vkGroupId,
        mapPhoto,
        { filename: 'track-map.png', contentType: 'image/png' }
      );
    } catch (error) {
      if (!isOptionalAttachmentError(error)) {
        throw error;
      }

      logError('Не удалось прикрепить карту трека к VK:', error);
    }
  }

  let trackDocAttachment =
    track?.gpxKey && publication?.vkTrackDocStorageKey === track.gpxKey
      ? (publication.vkTrackDocAttachment ?? null)
      : null;

  if (track?.gpxKey && !trackDocAttachment) {
    const hasDocsScope = target.scope.split(/\s+/).includes('docs');

    if (!hasDocsScope) {
      logError(
        'GPX-файл не прикреплён к VK:',
        new Error('токен VK не содержит права docs')
      );
    } else {
      try {
        const gpx = await getStorageObject(track.gpxKey);
        const fileName = track.fileName || 'track.gpx';

        trackDocAttachment = await vkUploadWallDocument(
          accessToken,
          target.vkGroupId,
          gpx,
          fileName,
          fileName
        );
      } catch (error) {
        if (!isOptionalAttachmentError(error)) {
          throw error;
        }

        logError('Не удалось прикрепить GPX-файл к VK:', error);
      }
    }
  }

  const attachments = [
    photoAttachment,
    ...(mapPhotoAttachment ? [mapPhotoAttachment] : []),
    ...(trackDocAttachment ? [trackDocAttachment] : []),
  ].join(',');
  let postId = publication?.vkPostId ?? null;

  if (postId) {
    await vkWallEdit(
      accessToken,
      target.vkGroupId,
      postId,
      message,
      attachments
    );
  } else {
    postId = await vkWallPost(
      accessToken,
      target.vkGroupId,
      message,
      attachments,
      postGuid(job)
    );
  }

  await VkPublicationModel.findOneAndUpdate(
    { announcementId: announcement._id, targetId: target._id },
    {
      $set: {
        communityId: announcement.communityId,
        vkPostId: postId,
        vkPhotoAttachment: photoAttachment,
        vkPhotoStorageKey: photoStorageKey,
        vkMapPhotoAttachment: mapPhotoAttachment,
        vkMapPhotoStorageKey: track?.imageKey ?? null,
        vkTrackDocAttachment: trackDocAttachment,
        vkTrackDocStorageKey: track?.gpxKey ?? null,
        lastSyncedAt: new Date(),
      },
    },
    { upsert: true }
  );
}

async function syncVkJob(
  accessToken: string,
  target: VkTargetLean,
  job: VkSyncJobLean
): Promise<void> {
  if (job.action === 'delete') {
    await deleteVkPublication(accessToken, target, job.announcementId);
    return;
  }

  await upsertVkPublication(accessToken, target, job);
}

async function handleJobError(
  job: VkSyncJobLean,
  target: VkTargetLean,
  error: unknown
): Promise<void> {
  const message = describeError(error);
  const attempts = job.attempts + 1;

  logError(
    `Не удалось синхронизировать объявление ${String(job.announcementId)} с VK:`,
    error
  );

  if (error instanceof VkReauthRequiredError) {
    await VkSyncJobModel.updateOne(
      { _id: job._id, revision: job.revision },
      { $set: { status: 'pending', lastError: message } }
    );
    return;
  }

  if (
    error instanceof VkApiError &&
    [5, 15, 27].includes(error.code)
  ) {
    await markVkTargetNeedsReconnect(target._id, message);
    await VkSyncJobModel.updateOne(
      { _id: job._id, revision: job.revision },
      { $set: { status: 'pending', lastError: message } }
    );
    return;
  }

  const canRetry =
    isVkRetryableError(error) && attempts < MAX_ATTEMPTS;

  await VkSyncJobModel.updateOne(
    { _id: job._id, revision: job.revision },
    canRetry
      ? {
          $set: {
            status: 'pending',
            attempts,
            nextAttemptAt: new Date(Date.now() + retryDelay(attempts)),
            lastError: message,
          },
        }
      : {
          $set: {
            status: 'error',
            attempts,
            nextAttemptAt: null,
            lastError: message,
          },
        }
  );
  await VkTargetModel.updateOne(
    { _id: target._id },
    { $set: { lastError: message } }
  );

  if (!canRetry) {
    await notifyVkRepostError(target._id, message);
  }
}

async function processVkJob(job: VkSyncJobLean): Promise<void> {
  const target = await VkTargetModel.findById(job.targetId).lean<VkTargetLean>();

  if (!target || !target.enabled || target.needsReconnect) {
    return;
  }

  try {
    const accessToken = await getVkAccessToken(target);

    await syncVkJob(accessToken, target, job);
    await VkSyncJobModel.updateOne(
      { _id: job._id, revision: job.revision },
      {
        $set: {
          status: 'done',
          nextAttemptAt: null,
          lastError: null,
        },
      }
    );
    await VkTargetModel.updateOne(
      { _id: target._id },
      { $set: { lastError: null, lastNotifiedError: null } }
    );
  } catch (error) {
    await handleJobError(job, target, error);
  }
}

export async function processPendingVkJobs(): Promise<void> {
  const targets = await VkTargetModel.find({
    enabled: true,
    needsReconnect: false,
  })
    .select('_id')
    .lean();

  if (!targets.length) {
    return;
  }

  const jobs = await VkSyncJobModel.find({
    status: 'pending',
    targetId: { $in: targets.map((target) => target._id) },
    nextAttemptAt: { $lte: new Date() },
  })
    .sort({ nextAttemptAt: 1, createdAt: 1 })
    .limit(JOBS_PER_TICK)
    .lean<VkSyncJobLean[]>();

  for (const job of jobs) {
    await processVkJob(job);
  }
}

export function startVkSyncWorker(): () => void {
  let running = false;
  let stopped = false;

  const tick = (): void => {
    if (running || stopped) {
      return;
    }

    running = true;
    void processPendingVkJobs()
      .catch((error: unknown) => logError('Ошибка очереди VK:', error))
      .finally(() => {
        running = false;
      });
  };

  const timer = setInterval(tick, WORKER_INTERVAL_MS);
  tick();

  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
