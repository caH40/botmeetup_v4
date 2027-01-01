import { Schema, model, type InferSchemaType } from 'mongoose';

const vkPublicationSchema = new Schema(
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
    vkPostId: { type: Number, required: true },
    vkPhotoAttachment: { type: String, required: true },
    vkPhotoStorageKey: { type: String, required: true },
    vkMapPhotoAttachment: { type: String, default: null },
    vkMapPhotoStorageKey: { type: String, default: null },
    vkTrackDocAttachment: { type: String, default: null },
    vkTrackDocStorageKey: { type: String, default: null },
    lastSyncedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

vkPublicationSchema.index({ announcementId: 1, targetId: 1 }, { unique: true });

export type VkPublication = InferSchemaType<typeof vkPublicationSchema>;

export const VkPublicationModel = model('VkPublication', vkPublicationSchema);
