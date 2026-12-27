import { DateTime } from 'luxon';

import { AnnouncementModel } from '../models/Announcement.js';

export async function countUserAnnouncementsToday(
  userId: number,
  timezone: string,
  now: Date = new Date()
): Promise<number> {
  const localNow = DateTime.fromJSDate(now).setZone(timezone);

  if (!localNow.isValid) {
    throw new Error(`Неверная таймзона: ${timezone}`);
  }

  const start = localNow.startOf('day').toJSDate();
  const end = localNow.plus({ days: 1 }).startOf('day').toJSDate();

  return AnnouncementModel.countDocuments({
    authorTelegramId: userId,
    createdAt: { $gte: start, $lt: end },
    status: { $nin: ['cancelled', 'deleted'] },
  });
}
