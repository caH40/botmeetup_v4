import { Schema, model, type InferSchemaType } from 'mongoose';

const vkTargetSchema = new Schema(
  {
    communityId: {
      type: Schema.Types.ObjectId,
      ref: 'Community',
      required: true,
      index: true,
    },
    provider: { type: String, enum: ['vk'], required: true, default: 'vk' },
    vkGroupId: { type: Number, required: true },
    vkGroupName: { type: String, default: null },
    vkUserId: { type: Number, required: true },
    accessTokenEnc: { type: String, required: true },
    refreshTokenEnc: { type: String, default: null },
    deviceId: { type: String, required: true },
    tokenExpiresAt: { type: Date, default: null },
    scope: { type: String, default: '' },
    enabled: { type: Boolean, default: true },
    needsReconnect: { type: Boolean, default: false },
    lastError: { type: String, default: null },
    lastNotifiedError: { type: String, default: null },
    connectedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

vkTargetSchema.index({ communityId: 1, vkGroupId: 1 }, { unique: true });

export type VkTarget = InferSchemaType<typeof vkTargetSchema>;

export const VkTargetModel = model('VkTarget', vkTargetSchema);
