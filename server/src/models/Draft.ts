import { Schema, model, type InferSchemaType } from 'mongoose';

import {
  ACTIVITY_TYPES,
  DRAFT_TTL_HOURS,
} from '../config/constants.js';

const draftSchema = new Schema(
  {
    telegramUserId: { type: Number, required: true, unique: true },
    communityId: { type: Schema.Types.ObjectId, ref: 'Community', required: true },
    activityType: {
      type: String,
      enum: ACTIVITY_TYPES,
      default: null,
    },
    date: { type: String, default: null },
    time: { type: String, default: null },
    distance: { type: String, default: null },
    speed: { type: String, default: null },
    description: { type: String, default: null },
    photoFileId: { type: String, default: null },
    trackId: { type: Schema.Types.ObjectId, ref: 'Track', default: null },
    startPlaceId: { type: Schema.Types.ObjectId, ref: 'Place', default: null },
    weatherPlaceId: { type: Schema.Types.ObjectId, ref: 'Place', default: null },
    editingAnnouncementId: { type: Schema.Types.ObjectId, ref: 'Announcement', default: null },
    step: { type: String, default: null },
    menuMessageId: { type: Number, default: null },
    previewMessageId: { type: Number, default: null },
    messageIds: { type: [Number], default: [] },
    expiresAt: {
      type: Date,
      required: true,
      default: () => new Date(Date.now() + DRAFT_TTL_HOURS * 60 * 60 * 1000),
    },
  },
  { timestamps: true }
);

draftSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type Draft = InferSchemaType<typeof draftSchema>;

export const DraftModel = model('Draft', draftSchema);
