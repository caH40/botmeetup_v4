import { Schema, model, type InferSchemaType } from 'mongoose';

import { COMMUNITY_MEMBER_ROLES } from '../config/constants.js';

const communityMemberSchema = new Schema(
  {
    communityId: {
      type: Schema.Types.ObjectId,
      ref: 'Community',
      required: true,
      index: true,
    },
    telegramUserId: { type: Number, required: true },
    role: { type: String, enum: COMMUNITY_MEMBER_ROLES, required: true },
  },
  { timestamps: true }
);

communityMemberSchema.index({ communityId: 1, telegramUserId: 1 }, { unique: true });

export type CommunityMember = InferSchemaType<typeof communityMemberSchema>;

export const CommunityMemberModel = model('CommunityMember', communityMemberSchema);
