import { Schema, model, type InferSchemaType } from 'mongoose';

const vkSyncJobSchema = new Schema(
  {
    announcementId: {
      type: Schema.Types.ObjectId,
      ref: 'Announcement',
      required: true,
      index: true,
    },
    targetId: {
      type: Schema.Types.ObjectId,
      ref: 'VkTarget',
      required: true,
      index: true,
    },
    communityId: {
      type: Schema.Types.ObjectId,
      ref: 'Community',
      required: true,
      index: true,
    },
    action: {
      type: String,
      enum: ['upsert', 'delete'],
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'done', 'error'],
      default: 'pending',
      index: true,
    },
    attempts: { type: Number, default: 0 },
    revision: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: () => new Date() },
    lastError: { type: String, default: null },
  },
  { timestamps: true }
);

vkSyncJobSchema.index({ announcementId: 1, targetId: 1 }, { unique: true });
vkSyncJobSchema.index({ status: 1, nextAttemptAt: 1 });

export type VkSyncJob = InferSchemaType<typeof vkSyncJobSchema>;

export const VkSyncJobModel = model('VkSyncJob', vkSyncJobSchema);
