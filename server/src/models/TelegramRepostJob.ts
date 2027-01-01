import { Schema, model, type InferSchemaType } from 'mongoose';

const telegramRepostJobSchema = new Schema(
  {
    announcementId: {
      type: Schema.Types.ObjectId,
      ref: 'Announcement',
      required: true,
      index: true,
    },
    targetId: {
      type: Schema.Types.ObjectId,
      ref: 'TelegramTarget',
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

telegramRepostJobSchema.index(
  { announcementId: 1, targetId: 1 },
  { unique: true }
);
telegramRepostJobSchema.index({ status: 1, nextAttemptAt: 1 });

export type TelegramRepostJob = InferSchemaType<typeof telegramRepostJobSchema>;

export const TelegramRepostJobModel = model(
  'TelegramRepostJob',
  telegramRepostJobSchema
);
