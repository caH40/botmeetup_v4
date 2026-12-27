import { UserModel } from '../models/User.js';

export type TelegramUserInput = {
  id: number;
  username?: string;
  first_name?: string;
  last_name?: string;
  language_code?: string;
};

export async function upsertTelegramUser(user: TelegramUserInput) {
  return UserModel.findOneAndUpdate(
    { telegramId: user.id },
    {
      $set: {
        username: user.username ?? null,
        firstName: user.first_name ?? null,
        lastName: user.last_name ?? null,
        languageCode: user.language_code ?? null,
      },
    },
  { upsert: true, returnDocument: 'after' }
  ).lean();
}

export async function setPendingAction(
  telegramId: number,
  pendingAction: string | null
): Promise<void> {
  await UserModel.updateOne({ telegramId }, { $set: { pendingAction } });
}
