import { Schema, model, type InferSchemaType } from 'mongoose';

const voteSchema = new Schema(
  {
    telegramUserId: { type: Number, default: null },
    username: { type: String, default: null },
    firstName: { type: String, default: null },
    voterChatId: { type: Number, default: null },
    voterChatTitle: { type: String, default: null },
    optionIds: { type: [Number], default: [] },
  },
  { _id: false }
);

const pollSchema = new Schema(
  {
    announcementId: {
      type: Schema.Types.ObjectId,
      ref: 'Announcement',
      required: true,
      unique: true,
    },
    pollTelegramId: { type: String, required: true, unique: true },
    chatId: { type: Number, default: null },
    messageId: { type: Number, default: null },
    options: { type: [String], default: [] },
    votes: { type: [voteSchema], default: [] },
  },
  { timestamps: true }
);

export type Poll = InferSchemaType<typeof pollSchema>;

export const PollModel = model('Poll', pollSchema);
