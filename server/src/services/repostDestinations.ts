import type { Types } from 'mongoose';

import type { Community } from '../models/Community.js';
import {
  TelegramTargetModel,
  type TelegramTarget,
} from '../models/TelegramTarget.js';
import { VkTargetModel, type VkTarget } from '../models/VkTarget.js';
import { isVkOAuthConfigured } from './vkOAuth.js';

type CommunityLean = Community & { _id: Types.ObjectId };
type VkTargetLean = VkTarget & { _id: Types.ObjectId };
type TelegramTargetLean = TelegramTarget & { _id: Types.ObjectId };

export type RepostDestinationDto = {
  id: string;
  provider: 'vk' | 'telegram';
  name: string;
  externalId: number;
  enabled: boolean;
  needsReconnect: boolean;
  lastError: string | null;
  chatType?: 'channel' | 'group' | 'supergroup';
};

export type RepostCommunityDto = {
  id: string;
  title: string;
  channelUsername: string | null;
  destinations: RepostDestinationDto[];
  repostErrorNotifications: boolean;
  providers: {
    vk: { configured: boolean };
    telegram: { configured: boolean };
  };
};

function repostDestinationDto(target: VkTargetLean): RepostDestinationDto {
  return {
    id: String(target._id),
    provider: target.provider ?? 'vk',
    name: target.vkGroupName ?? `ID ${target.vkGroupId}`,
    externalId: target.vkGroupId,
    enabled: target.enabled,
    needsReconnect: target.needsReconnect,
    lastError: target.lastError ?? null,
  };
}

function telegramDestinationDto(
  target: TelegramTargetLean
): RepostDestinationDto {
  return {
    id: String(target._id),
    provider: 'telegram',
    name: target.title,
    externalId: target.chatId,
    enabled: target.enabled,
    needsReconnect: false,
    lastError: target.lastError ?? null,
    chatType: target.chatType,
  };
}

export async function repostCommunityDto(
  community: CommunityLean
): Promise<RepostCommunityDto> {
  const [vkTargets, telegramTargets] = await Promise.all([
    VkTargetModel.find({
      communityId: community._id,
    })
      .sort({ createdAt: 1 })
      .lean<VkTargetLean[]>(),
    TelegramTargetModel.find({
      communityId: community._id,
    })
      .sort({ createdAt: 1 })
      .lean<TelegramTargetLean[]>(),
  ]);

  return {
    id: String(community._id),
    title: community.title,
    channelUsername: community.channelUsername ?? null,
    destinations: [
      ...vkTargets.map(repostDestinationDto),
      ...telegramTargets.map(telegramDestinationDto),
    ],
    repostErrorNotifications: community.repostErrorNotifications === true,
    providers: {
      vk: { configured: isVkOAuthConfigured() },
      telegram: { configured: true },
    },
  };
}
