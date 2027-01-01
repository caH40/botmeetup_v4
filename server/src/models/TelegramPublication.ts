import { Schema, model, type InferSchemaType } from 'mongoose';

const telegramPublicationSchema = new Schema(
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
    messageId: { type: Number, required: true },
    sourcePhotoKey: { type: String, required: true },
    sourceChannelMessageId: { type: Number, required: true },
  },
  { timestamps: true }
);

telegramPublicationSchema.index(
  { announcementId: 1, targetId: 1 },
  { unique: true }
);

export type TelegramPublication = InferSchemaType<
  typeof telegramPublicationSchema
>;

export const TelegramPublicationModel = model(
  'TelegramPublication',
  telegramPublicationSchema
);
