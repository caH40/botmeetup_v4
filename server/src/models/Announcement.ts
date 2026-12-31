import { Schema, model, type InferSchemaType } from 'mongoose';

import {
  ACTIVITY_TYPES,
  ANNOUNCEMENT_STATUSES,
} from '../config/constants.js';

const weatherSnapshotSchema = new Schema(
  {
    tempDay: { type: Number, default: null },
    tempMin: { type: Number, default: null },
    tempMax: { type: Number, default: null },
    humidity: { type: Number, default: null },
    windSpeed: { type: Number, default: null },
    pop: { type: Number, default: null },
    description: { type: String, default: null },
    icon: { type: String, default: null },
    updatedAt: { type: Date, default: null },
  },
  { _id: false }
);

const announcementSchema = new Schema(
  {
    communityId: {
      type: Schema.Types.ObjectId,
      ref: 'Community',
      required: true,
      index: true,
    },
    authorTelegramId: { type: Number, required: true },
    authorUsername: { type: String, default: null },
    activityType: {
      type: String,
      enum: ACTIVITY_TYPES,
      default: null,
    },
    startAt: { type: Date, required: true },
    timezone: { type: String, required: true },
    distance: { type: String, required: true },
    speed: { type: String, required: true },
    description: { type: String, default: null },
    photoKey: { type: String, required: true },
    cancelledPhotoKey: { type: String, default: null },
    trackId: { type: Schema.Types.ObjectId, ref: 'Track', default: null },
    trackMessageId: { type: Number, default: null },
    startPlaceId: { type: Schema.Types.ObjectId, ref: 'Place', required: true },
    weatherPlaceId: { type: Schema.Types.ObjectId, ref: 'Place', required: true },
    weather: { type: weatherSnapshotSchema, default: null },
    channelMessageId: { type: Number, required: true },
    discussionMessageId: { type: Number, default: null },
    weatherMessageId: { type: Number, default: null },
    pollTelegramId: { type: String, default: null },
    status: { type: String, enum: ANNOUNCEMENT_STATUSES, default: 'published', index: true },
    finishedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: Number, default: null },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: Number, default: null },
  },
  { timestamps: true }
);

announcementSchema.index({ communityId: 1, status: 1, startAt: 1 });
announcementSchema.index({ communityId: 1, channelMessageId: 1 }, { unique: true });

export type Announcement = InferSchemaType<typeof announcementSchema>;

export const AnnouncementModel = model('Announcement', announcementSchema);
