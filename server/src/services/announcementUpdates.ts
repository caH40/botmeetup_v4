import { bot } from '../bot/instance.js';
import type { Community } from '../models/Community.js';
import { CommunityModel } from '../models/Community.js';
import type { Types } from 'mongoose';

import { AnnouncementModel } from '../models/Announcement.js';
import { getAnnouncementCaption, type AnnouncementLean } from './announcementViews.js';

type CommunityLean = Community & { _id: Types.ObjectId };

export async function updateAnnouncementChannelCaption(
  announcementId: Types.ObjectId | string
): Promise<void> {
  const announcement = await AnnouncementModel.findById(announcementId).lean<AnnouncementLean>();

  if (
    !announcement ||
    (announcement.status !== 'published' && announcement.status !== 'finished')
  ) {
    return;
  }

  const community = await CommunityModel.findById(announcement.communityId).lean<CommunityLean>();

  if (!community) {
    return;
  }

  const caption = await getAnnouncementCaption(announcement);

  try {
    await bot.telegram.editMessageCaption(
      community.channelId,
      announcement.channelMessageId,
      undefined,
      caption,
      { parse_mode: 'HTML' }
    );
  } catch (error) {
    const description = (
      error as Error & { response?: { description?: string } }
    ).response?.description;
    const message = (description ?? (error instanceof Error ? error.message : '')).toLowerCase();

    if (message.includes('message is not modified')) {
      return;
    }

    throw error;
  }
}
