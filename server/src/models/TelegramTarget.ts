import { Schema, model, type InferSchemaType } from 'mongoose';

export const TELEGRAM_TARGET_CHAT_TYPES = [
  'channel',
  'group',
  'supergroup',
] as const;

const telegramTargetSchema = new Schema(
  {
    communityId: {
      type: Schema.Types.ObjectId,
      ref: 'Community',
      required: true,
      index: true,
    },
    chatId: { type: Number, required: true },
    chatType: {
      type: String,
      enum: TELEGRAM_TARGET_CHAT_TYPES,
      required: true,
    },
    title: { type: String, required: true },
    username: { type: String, default: null },
    enabled: { type: Boolean, default: true },
    lastError: { type: String, default: null },
    lastNotifiedError: { type: String, default: null },
    connectedAt: { type: Date, default: () => new Date() },
  },
  { timestamps: true }
);

telegramTargetSchema.index({ communityId: 1, chatId: 1 }, { unique: true });

export type TelegramTarget = InferSchemaType<typeof telegramTargetSchema>;

export const TelegramTargetModel = model('TelegramTarget', telegramTargetSchema);
