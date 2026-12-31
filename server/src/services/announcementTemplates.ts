import type { Types } from 'mongoose';

import type { ActivityType } from '../config/constants.js';
import { AnnouncementModel } from '../models/Announcement.js';
import { UserModel } from '../models/User.js';
import type { AnnouncementLean } from './announcementViews.js';
import {
  copyStorageObject,
  DRAFT_CACHE_CONTROL,
} from './storage.js';
import { draftPhotoStorageKey } from '../utils/storageKeys.js';

const TEMPLATE_LIST_LIMIT = 10;

export async function listFinishedAnnouncementsForTemplate(
  userId: number,
  allowedActivityTypes: readonly ActivityType[]
): Promise<AnnouncementLean[]> {
  const user = await UserModel.findOne({ telegramId: userId })
    .select({ hiddenTemplateAnnouncementIds: 1 })
    .lean();

  return AnnouncementModel.find({
    authorTelegramId: userId,
    status: 'finished',
    activityType: { $in: [...allowedActivityTypes] },
    _id: { $nin: user?.hiddenTemplateAnnouncementIds ?? [] },
  })
    .sort({ startAt: -1 })
    .limit(TEMPLATE_LIST_LIMIT)
    .lean<AnnouncementLean[]>();
}

export async function copyAnnouncementPhotoToDraft(
  sourcePhotoKey: string,
  draftId: string
): Promise<string> {
  const photoKey = draftPhotoStorageKey(draftId);

  await copyStorageObject({
    sourceKey: sourcePhotoKey,
    destinationKey: photoKey,
    contentType: 'image/jpeg',
    cacheControl: DRAFT_CACHE_CONTROL,
  });

  return photoKey;
}

export async function hideFinishedAnnouncementFromTemplates(
  userId: number,
  announcementId: Types.ObjectId
): Promise<void> {
  await UserModel.updateOne(
    { telegramId: userId },
    { $addToSet: { hiddenTemplateAnnouncementIds: announcementId } }
  );
}
