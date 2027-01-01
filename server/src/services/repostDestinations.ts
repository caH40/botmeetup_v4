import type { Types } from 'mongoose';

import type { Community } from '../models/Community.js';
import { VkTargetModel, type VkTarget } from '../models/VkTarget.js';
import { isVkOAuthConfigured } from './vkOAuth.js';

type CommunityLean = Community & { _id: Types.ObjectId };
type VkTargetLean = VkTarget & { _id: Types.ObjectId };

export type RepostDestinationDto = {
  id: string;
  provider: 'vk';
  name: string;
  externalId: number;
  enabled: boolean;
  needsReconnect: boolean;
  lastError: string | null;
};

export type RepostCommunityDto = {
  id: string;
  title: string;
  channelUsername: string | null;
  destinations: RepostDestinationDto[];
  providers: {
    vk: { configured: boolean };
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

export async function repostCommunityDto(
  community: CommunityLean
): Promise<RepostCommunityDto> {
  const targets = await VkTargetModel.find({
    communityId: community._id,
  })
    .sort({ createdAt: 1 })
    .lean<VkTargetLean[]>();

  return {
    id: String(community._id),
    title: community.title,
    channelUsername: community.channelUsername ?? null,
    destinations: targets.map(repostDestinationDto),
    providers: {
      vk: { configured: isVkOAuthConfigured() },
    },
  };
}
