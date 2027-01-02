import { Schema, model, type InferSchemaType } from 'mongoose';

import { ACTIVITY_TYPES } from '../config/constants.js';

const citySchema = new Schema(
  {
    name: { type: String, required: true },
    lat: { type: Number, required: true },
    lon: { type: Number, required: true },
  },
  { _id: false }
);

const keysSchema = new Schema(
  {
    yandexMapsApiKey: { type: String, default: null },
    yandexGeocoderApiKeyEnc: { type: String, default: null },
    openWeatherApiKeyEnc: { type: String, default: null },
  },
  { _id: false }
);

const communitySchema = new Schema(
  {
    title: { type: String, required: true },
    channelId: { type: Number, required: true, unique: true },
    channelUsername: { type: String, default: null },
    discussionChatId: { type: Number, required: true, unique: true },
    ownerTelegramId: { type: Number, required: true, index: true },
    city: { type: citySchema, default: null },
    timezone: { type: String, default: null },
    activityTypes: {
      type: [{ type: String, enum: ACTIVITY_TYPES }],
      default: () => [...ACTIVITY_TYPES],
    },
    keys: { type: keysSchema, default: () => ({}) },
    keysUpdatedAt: { type: Date, default: null },
    repostErrorNotifications: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export type Community = InferSchemaType<typeof communitySchema>;

export const CommunityModel = model('Community', communitySchema);
