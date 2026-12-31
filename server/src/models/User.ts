import { Schema, model, type InferSchemaType } from 'mongoose';

const userSchema = new Schema(
  {
    telegramId: { type: Number, required: true, unique: true },
    username: { type: String, default: null },
    firstName: { type: String, default: null },
    lastName: { type: String, default: null },
    languageCode: { type: String, default: null },
    lastCommunityId: { type: Schema.Types.ObjectId, ref: 'Community', default: null },
    pendingAction: { type: String, default: null },
    editListMessageIds: { type: [Number], default: [] },
    hiddenTemplateAnnouncementIds: {
      type: [{ type: Schema.Types.ObjectId, ref: 'Announcement' }],
      default: [],
    },
  },
  { timestamps: true }
);

export type User = InferSchemaType<typeof userSchema>;

export const UserModel = model('User', userSchema);
