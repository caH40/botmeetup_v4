import type { Types } from 'mongoose';
import type { Context } from 'telegraf';

import { POLL_OPTIONS } from '../config/constants.js';
import { getDictionary } from '../i18n/index.js';
import { AnnouncementModel } from '../models/Announcement.js';
import { CommunityModel, type Community } from '../models/Community.js';
import { PlaceModel, type Place } from '../models/Place.js';
import { PollModel } from '../models/Poll.js';
import { TrackModel } from '../models/Track.js';
import type { AnnouncementLean } from '../services/announcementViews.js';
import { updateAnnouncementChannelCaption } from '../services/announcementUpdates.js';
import { getCommunityKeys } from '../services/communityKeys.js';
import { enqueueTelegramRepostForAnnouncement } from '../services/telegramRepost.js';
import type { WeatherForCaption } from '../services/announcementCaption.js';
import { buildWeatherMessageText } from '../services/weatherMessage.js';
import { buildTrackPhotoCaption } from '../services/trackCaption.js';
import {
  pollVoterDisplayName,
  resolvePollVoter,
} from '../utils/pollVoter.js';
import { describeTelegramError, withTelegramRetry } from '../utils/telegramError.js';
import { sendTelegramPhoto } from '../utils/telegramPhoto.js';
import { buildPublicUrl } from '../utils/url.js';
import { bot } from './instance.js';
import { getStorageObject } from '../services/storage.js';

const dictionary = getDictionary();
const t = dictionary.bot.rideon;

type CommunityLean = Community & { _id: Types.ObjectId };
type PlaceLean = Place & { _id: Types.ObjectId };

type ChannelForwardMessage = {
  is_automatic_forward?: boolean;
  forward_origin?: {
    type?: string;
    message_id?: number;
    chat?: { id?: number; type?: string };
  };
};

function logError(prefix: string, error: unknown): void {
  console.error(prefix, describeTelegramError(error));
}

function getAutomaticChannelForward(
  message: unknown
): { channelId: number; channelMessageId: number } | null {
  const candidate = message as ChannelForwardMessage;

  if (!candidate.is_automatic_forward) {
    return null;
  }

  const origin = candidate.forward_origin;

  if (
    origin?.type !== 'channel' ||
    origin.chat?.type !== 'channel' ||
    typeof origin.chat.id !== 'number' ||
    typeof origin.message_id !== 'number'
  ) {
    return null;
  }

  return {
    channelId: origin.chat.id,
    channelMessageId: origin.message_id,
  };
}

async function createPollForAnnouncement(args: {
  discussionChatId: number;
  discussionMessageId: number;
  announcement: AnnouncementLean;
}): Promise<void> {
  const options = [...POLL_OPTIONS];
  const question =
    args.announcement.activityType === 'run'
      ? t.pollQuestionRun
      : args.announcement.activityType === 'hiking'
        ? t.pollQuestionHiking
        : t.pollQuestion;
  const pollMessage = await withTelegramRetry(() =>
    bot.telegram.sendPoll(args.discussionChatId, question, options, {
      is_anonymous: false,
      reply_parameters: { message_id: args.discussionMessageId },
    })
  );

  await PollModel.create({
    announcementId: args.announcement._id,
    pollTelegramId: pollMessage.poll.id,
    chatId: args.discussionChatId,
    messageId: pollMessage.message_id,
    options,
    votes: [],
  });
  await AnnouncementModel.updateOne(
    { _id: args.announcement._id },
    { $set: { pollTelegramId: pollMessage.poll.id } }
  );
}

function getWeatherForCaption(announcement: AnnouncementLean): WeatherForCaption | null {
  if (!announcement.weather) {
    return null;
  }

  return {
    tempDay: announcement.weather.tempDay,
    tempMin: announcement.weather.tempMin,
    tempMax: announcement.weather.tempMax,
    humidity: announcement.weather.humidity,
    windSpeed: announcement.weather.windSpeed,
    pop: announcement.weather.pop,
    description: announcement.weather.description,
  };
}

async function createWeatherMessage(args: {
  discussionChatId: number;
  discussionMessageId: number;
  announcement: AnnouncementLean;
  community: CommunityLean;
}): Promise<void> {
  if (!getCommunityKeys(args.community).canUseWeather) {
    return;
  }

  const weatherPlace = await PlaceModel.findById(
    args.announcement.weatherPlaceId
  ).lean<PlaceLean>();

  if (!weatherPlace) {
    return;
  }

  const text = buildWeatherMessageText({
    place: weatherPlace,
    weather: getWeatherForCaption(args.announcement),
    updatedAt: args.announcement.weather?.updatedAt ?? null,
    timezone: args.community.timezone ?? undefined,
  });
  const message = await withTelegramRetry(() =>
    bot.telegram.sendMessage(args.discussionChatId, text, {
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      reply_parameters: { message_id: args.discussionMessageId },
    })
  );

  await AnnouncementModel.updateOne(
    { _id: args.announcement._id },
    { $set: { weatherMessageId: message.message_id } }
  );
}

export async function createTrackMessage(args: {
  discussionChatId: number;
  discussionMessageId: number;
  announcement: AnnouncementLean;
}): Promise<void> {
  if (!args.announcement.trackId) {
    return;
  }

  const track = await TrackModel.findById(args.announcement.trackId).lean();

  if (!track) {
    return;
  }

  const image = await getStorageObject(track.imageKey);
  const message = await withTelegramRetry(
    () =>
      sendTelegramPhoto({
        chatId: args.discussionChatId,
        photo: image,
        filename: 'track.png',
        caption: buildTrackPhotoCaption(track),
        parseMode: 'HTML',
        replyToMessageId: args.discussionMessageId,
        replyMarkup: {
          inline_keyboard: [
            [
              {
                text: t.trackOpenButton,
                url: buildPublicUrl(`/track/${track.token}`),
              },
            ],
          ],
        },
      }),
    { attempts: 3 }
  );

  await AnnouncementModel.updateOne(
    { _id: args.announcement._id },
    { $set: { trackMessageId: message.message_id } }
  );
}

async function handleAutomaticForward(ctx: {
  chat?: { id?: number; type?: string };
  message?: { message_id?: number } & ChannelForwardMessage;
}): Promise<boolean> {
  const chat = ctx.chat;
  const message = ctx.message;

  if (!chat || !message || typeof message.message_id !== 'number') {
    return false;
  }

  const forward = getAutomaticChannelForward(message);

  if (!forward) {
    return false;
  }

  const community = await CommunityModel.findOne({
    discussionChatId: chat.id,
    channelId: forward.channelId,
    isActive: true,
  }).lean<CommunityLean>();

  if (!community) {
    return false;
  }

  const original = await AnnouncementModel.findOne({
    communityId: community._id,
    channelMessageId: forward.channelMessageId,
    status: 'published',
  }).lean<AnnouncementLean>();

  if (!original) {
    return false;
  }

  const claimed = await AnnouncementModel.findOneAndUpdate(
    {
      _id: original._id,
      discussionMessageId: null,
      status: 'published',
    },
    { $set: { discussionMessageId: message.message_id } },
    { returnDocument: 'after' }
  ).lean<AnnouncementLean>();

  if (!claimed || typeof chat.id !== 'number') {
    return true;
  }

  try {
    await createPollForAnnouncement({
      discussionChatId: chat.id,
      discussionMessageId: message.message_id,
      announcement: claimed,
    });
  } catch (error) {
    logError('Не удалось создать опрос для объявления:', error);
  }

  try {
    await createWeatherMessage({
      discussionChatId: chat.id,
      discussionMessageId: message.message_id,
      announcement: claimed,
      community,
    });
  } catch (error) {
    logError('Не удалось создать сообщение о погоде:', error);
  }

  try {
    await createTrackMessage({
      discussionChatId: chat.id,
      discussionMessageId: message.message_id,
      announcement: claimed,
    });
  } catch (error) {
    logError('Не удалось отправить сообщение с треком:', error);
  }

  return true;
}

async function handlePollAnswer(ctx: Context): Promise<void> {
  const answer = ctx.pollAnswer;

  if (!answer) {
    return;
  }

  const voter = resolvePollVoter(answer);

  if (!voter) {
    return;
  }

  const poll = await PollModel.findOne({ pollTelegramId: answer.poll_id });

  if (!poll) {
    return;
  }

  const announcement = await AnnouncementModel.findById(poll.announcementId).lean<AnnouncementLean>();

  if (!announcement) {
    return;
  }

  if (announcement.status !== 'published' && announcement.status !== 'finished') {
    return;
  }

  const community = await CommunityModel.findById(announcement.communityId).lean<CommunityLean>();

  if (!community || typeof community.discussionChatId !== 'number') {
    return;
  }

  if (announcement.startAt.getTime() <= Date.now()) {
    const name = pollVoterDisplayName(voter, t.participantFallback);

    await bot.telegram
      .sendMessage(community.discussionChatId, t.lateVote(name), {
        ...(poll.messageId
          ? { reply_parameters: { message_id: poll.messageId } }
          : {}),
      })
      .catch((error: unknown) => logError('Не удалось отправить сообщение об опоздании:', error));
    return;
  }

  if (voter.kind === 'chat') {
    await PollModel.updateOne(
      { _id: poll._id },
      { $pull: { votes: { voterChatId: voter.chatId } } }
    );

    if (answer.option_ids.length) {
      await PollModel.updateOne(
        { _id: poll._id },
        {
          $push: {
            votes: {
              voterChatId: voter.chatId,
              voterChatTitle: voter.title,
              optionIds: [...answer.option_ids],
            },
          },
        }
      );
    }
  } else {
    await PollModel.updateOne(
      { _id: poll._id },
      { $pull: { votes: { telegramUserId: voter.userId } } }
    );

    if (answer.option_ids.length) {
      await PollModel.updateOne(
        { _id: poll._id },
        {
          $push: {
            votes: {
              telegramUserId: voter.userId,
              username: voter.username,
              firstName: voter.firstName,
              optionIds: [...answer.option_ids],
            },
          },
        }
      );
    }
  }

  try {
    const captionChanged = await updateAnnouncementChannelCaption(
      announcement._id
    );

    if (captionChanged) {
      await enqueueTelegramRepostForAnnouncement(announcement._id, 'upsert');
    }
  } catch (error) {
    logError('Не удалось обновить подпись после голосования:', error);
  }
}

export function registerRideonDiscussion(): void {
  bot.on('message', async (ctx, next) => {
    if (ctx.chat?.type !== 'group' && ctx.chat?.type !== 'supergroup') {
      return next();
    }

    if (!ctx.message) {
      return next();
    }

    try {
      const handled = await handleAutomaticForward(ctx);

      if (handled) {
        return;
      }
    } catch (error) {
      logError('Ошибка обработки автопересылки канала:', error);
    }

    return next();
  });

  bot.on('poll_answer', async (ctx) => {
    try {
      await handlePollAnswer(ctx);
    } catch (error) {
      logError('Ошибка обработки голосования:', error);
    }
  });
}
