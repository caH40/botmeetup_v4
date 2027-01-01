import { Schema, model, type InferSchemaType } from 'mongoose';

const vkOAuthStateSchema = new Schema(
  {
    stateHash: { type: String, required: true, unique: true },
    communityId: {
      type: Schema.Types.ObjectId,
      ref: 'Community',
      required: true,
      index: true,
    },
    telegramUserId: { type: Number, required: true },
    vkCommunityRef: { type: String, required: true },
    codeVerifierEnc: { type: String, required: true },
    redirectUri: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

vkOAuthStateSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type VkOAuthState = InferSchemaType<typeof vkOAuthStateSchema>;

export const VkOAuthStateModel = model('VkOAuthState', vkOAuthStateSchema);
