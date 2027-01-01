import { DateTime } from 'luxon';
import { Types } from 'mongoose';
import type { Context } from 'telegraf';
import type { InlineKeyboardMarkup } from 'telegraf/types';

import {
  DEFAULT_ACTIVITY_TYPE,
  DRAFT_TTL_HOURS,
  MAX_PHOTO_FILE_BYTES,
  MAX_TRACK_FILE_BYTES,
  type ActivityType,
} from '../config/constants.js';
import { env } from '../config/env.js';
import { getDictionary } from '../i18n/index.js';
import { AnnouncementModel } from '../models/Announcement.js';
import { CommunityModel, type Community } from '../models/Community.js';
import { DraftModel, type Draft } from '../models/Draft.js';
import { PlaceModel, type Place } from '../models/Place.js';
import { UserModel } from '../models/User.js';
import { buildAnnouncementCaption } from '../services/announcementCaption.js';
import {
  copyAnnouncementPhotoToDraft,
  hideFinishedAnnouncementFromTemplates,
  listFinishedAnnouncementsForTemplate,
} from '../services/announcementTemplates.js';
import { countUserAnnouncementsToday } from '../services/announcementLimits.js';
import {
  countParticipants,
  getAnnouncementCaption,
  type AnnouncementLean,
} from '../services/announcementViews.js';
import {
  updateAnnouncementChannelCaption,
  updateAnnouncementWeatherMessage,
} from '../services/announcementUpdates.js';
import {
  checkChannelMembership,
  checkCommunityDiscussionLink,
} from '../services/communityAccess.js';
import { getCommunityKeys } from '../services/communityKeys.js';
import { enqueueTelegramRepostForAnnouncement } from '../services/telegramRepost.js';
import { createTrackFromGpx, promoteTrackMedia } from '../services/track.js';
import { SharedQuotaExceededError } from '../services/sharedQuota.js';
import {
  deleteStorageObject,
  DRAFT_CACHE_CONTROL,
  getStorageObject,
  PUBLIC_CACHE_CONTROL,
  putStorageObject,
} from '../services/storage.js';
import { setPendingAction, upsertTelegramUser } from '../services/users.js';
import { enqueueVkSyncForAnnouncement } from '../services/vkSync.js';
import {
  buildWeatherSnapshot,
  getWeatherForDate,
  weatherForecastToCaption,
  type WeatherForecastLean,
} from '../services/weather.js';
import {
  getActivityOptionGroup,
  getActivityDistanceOptions,
  getActivitySpeedOptions,
  getCommunityActivityTypes,
  isActivityType,
  normalizeActivityType,
} from '../utils/activity.js';
import {
  buildStartAt,
  getDateOptions,
  getTimeOptions,
  isStartPassed,
  toLocalDate,
  toLocalTime,
} from '../utils/time.js';
import { buildPublicUrl } from '../utils/url.js';
import { escapeHtml } from '../utils/html.js';
import { GpxParseError } from '../utils/gpx.js';
import { buildTemplateDraftFields } from '../utils/templateDraft.js';
import {
  draftPhotoStorageKey,
  publicAnnouncementPhotoStorageKey,
} from '../utils/storageKeys.js';
import { describeTelegramError, withTelegramRetry } from '../utils/telegramError.js';
import { downloadTelegramFile } from '../utils/telegramFile.js';
import { editTelegramPhoto, sendTelegramPhoto } from '../utils/telegramPhoto.js';
import { bot } from './instance.js';
import { createTrackMessage } from './rideonDiscussion.js';

const dictionary = getDictionary();
const t = dictionary.bot.rideon;
const MAX_DESCRIPTION_LENGTH = 500;
const MAX_CAPTION_LENGTH = 1024;
const MAX_COPY_TEXT_LENGTH = 256;

type DraftLean = Draft & { _id: Types.ObjectId };
type CommunityLean = Community & { _id: Types.ObjectId };
type ReadyCommunity = CommunityLean & { timezone: string };
type PlaceLean = Place & { _id: Types.ObjectId };

type CallbackHandler = () => Promise<string | null | void>;

const CB = {
  communityPrefix: 'ride_community:',
  date: 'ride_date',
  time: 'ride_time',
  distance: 'ride_distance',
  speed: 'ride_speed',
  activityType: 'ride_activity_type',
  picture: 'ride_picture',
  description: 'ride_description',
  track: 'ride_track',
  summary: 'ride_summary',
  templateList: 'ride_template_list',
  back: 'ride_back',
  previewEdit: 'ride_preview_edit',
  publish: 'ride_publish',
  setDatePrefix: 'ride_setdate:',
  setTimePrefix: 'ride_settime:',
  setDistancePrefix: 'ride_setdistance:',
  setSpeedPrefix: 'ride_setspeed:',
  setActivityTypePrefix: 'ride_settype:',
  setTemplatePrefix: 'ride_settemplate:',
  deleteTemplatePrefix: 'ride_deletetemplate:',
} as const;

function chatIdOf(ctx: Context): number | null {
  return ctx.chat?.id ?? ctx.from?.id ?? null;
}

function callbackMessageId(ctx: Context): number | null {
  return ctx.callbackQuery?.message?.message_id ?? null;
}

function matchValue(ctx: Context): string | undefined {
  return (ctx as Context & { match?: RegExpExecArray | null }).match?.[1];
}

function logError(prefix: string, error: unknown): void {
  console.error(prefix, describeTelegramError(error));
}

function isMessageNotModified(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const description = (
    error as Error & { response?: { description?: string } }
  ).response?.description;

  return (description ?? error.message).toLowerCase().includes('message is not modified');
}

async function deleteMessageSafe(
  ctx: Context,
  chatId: number,
  messageId: number | null | undefined
): Promise<void> {
  if (!messageId) {
    return;
  }

  try {
    await ctx.telegram.deleteMessage(chatId, messageId);
  } catch {
    // Сообщение могло быть уже удалено или недоступно.
  }
}

async function saveDraftFields(
  draftId: Types.ObjectId,
  fields: Partial<Draft>
): Promise<void> {
  await DraftModel.updateOne(
    { _id: draftId },
    {
      $set: {
        ...fields,
        expiresAt: new Date(Date.now() + DRAFT_TTL_HOURS * 3_600_000),
      },
    }
  );
}

async function getDraftForUser(userId: number): Promise<DraftLean | null> {
  const draft = await DraftModel.findOne({ telegramUserId: userId }).lean<DraftLean>();

  if (!draft) {
    return null;
  }

  if (draft.expiresAt.getTime() <= Date.now()) {
    await DraftModel.deleteOne({ _id: draft._id });
    return null;
  }

  return draft;
}

async function getCommunity(id: Types.ObjectId): Promise<ReadyCommunity | null> {
  const community = await CommunityModel.findOne({
    _id: id,
    isActive: true,
  }).lean<CommunityLean>();

  if (!community || !community.timezone) {
    return null;
  }

  return community as ReadyCommunity;
}

function withCheck(label: string, filled: boolean): string {
  return filled ? `${label} ✅` : label;
}

function activityTypeLabel(type: ActivityType): string {
  return t.activityTypes[type];
}

function speedButtonLabel(type: ActivityType): string {
  return type === 'run' ? t.buttonSpeedRun : t.buttonSpeed;
}

function selectedActivityType(value: unknown): ActivityType | null {
  return isActivityType(value) ? value : null;
}

function buildMenuKeyboard(draft: DraftLean): InlineKeyboardMarkup {
  const draftId = String(draft._id);
  const selectedType = selectedActivityType(draft.activityType);
  const activityType = selectedType ?? DEFAULT_ACTIVITY_TYPE;

  return {
    inline_keyboard: [
      [
        {
          text: selectedType
            ? t.activityTypeMenuLabel(activityTypeLabel(selectedType))
            : t.buttonActivityType,
          callback_data: CB.activityType,
        },
      ],
      [
        {
          text: withCheck(t.buttonDate, Boolean(draft.date)),
          callback_data: CB.date,
        },
        {
          text: withCheck(t.buttonTime, Boolean(draft.time)),
          callback_data: CB.time,
        },
      ],
      [
        {
          text: withCheck(t.buttonStartPlace, Boolean(draft.startPlaceId)),
          web_app: {
            url: buildPublicUrl('/mini-app/', { draft: draftId, entity: 'start' }),
          },
        },
        {
          text: withCheck(t.buttonWeatherPlace, Boolean(draft.weatherPlaceId)),
          web_app: {
            url: buildPublicUrl('/mini-app/', { draft: draftId, entity: 'weather' }),
          },
        },
      ],
      [
        {
          text: withCheck(t.buttonDistance, Boolean(draft.distance)),
          callback_data: CB.distance,
        },
        {
          text: withCheck(speedButtonLabel(activityType), Boolean(draft.speed)),
          callback_data: CB.speed,
        },
      ],
      [
        {
          text: withCheck(t.buttonPicture, Boolean(draft.photoKey)),
          callback_data: CB.picture,
        },
        {
          text: withCheck(t.buttonDescription, Boolean(draft.description)),
          callback_data: CB.description,
        },
      ],
      [
        {
          text: withCheck(t.buttonTrack, Boolean(draft.trackId)),
          callback_data: CB.track,
        },
      ],
      ...(draft.editingAnnouncementId
        ? []
        : [
            [
              {
                text: t.buttonUseTemplate,
                callback_data: CB.templateList,
              },
            ],
          ]),
      [{ text: t.buttonSummary, callback_data: CB.summary }],
    ],
  };
}

async function editOrSendMenuMessage(
  ctx: Context,
  draft: DraftLean,
  text: string,
  keyboard: InlineKeyboardMarkup,
  options: { parseMode?: 'HTML' } = {}
): Promise<void> {
  const chatId = chatIdOf(ctx);

  if (!chatId) {
    return;
  }

  const extra = {
    reply_markup: keyboard,
    ...(options.parseMode === 'HTML' ? { parse_mode: 'HTML' as const } : {}),
  };

  if (draft.menuMessageId) {
    try {
      await ctx.telegram.editMessageText(
        chatId,
        draft.menuMessageId,
        undefined,
        text,
        extra
      );
      return;
    } catch (error) {
      if (isMessageNotModified(error)) {
        return;
      }

      logError('Не удалось изменить меню /rideon:', error);
    }
  }

  const sent = await ctx.telegram.sendMessage(chatId, text, extra);

  draft.menuMessageId = sent.message_id;
  await saveDraftFields(draft._id, { menuMessageId: sent.message_id });
}

async function clearPreviewMessage(ctx: Context, draft: DraftLean): Promise<void> {
  if (!draft.previewMessageId) {
    return;
  }

  const chatId = chatIdOf(ctx);

  if (chatId) {
    await deleteMessageSafe(ctx, chatId, draft.previewMessageId);
  }

  draft.previewMessageId = null;
  await saveDraftFields(draft._id, { previewMessageId: null });
}

async function showMenu(ctx: Context, draft: DraftLean): Promise<void> {
  await clearPreviewMessage(ctx, draft);

  if (!selectedActivityType(draft.activityType)) {
    const community = await getCommunity(draft.communityId);
    const allowedTypes = getCommunityActivityTypes(community);

    if (allowedTypes.length === 1) {
      await saveDraftFields(draft._id, { activityType: allowedTypes[0] });
      draft.activityType = allowedTypes[0];
    } else {
      await showActivityTypePrompt(ctx, draft, false, allowedTypes);
      return;
    }
  }

  const title = draft.editingAnnouncementId ? t.menuTitleEditing : t.menuTitle;

  await editOrSendMenuMessage(ctx, draft, title, buildMenuKeyboard(draft));
}

async function showPrompt(
  ctx: Context,
  draft: DraftLean,
  text: string,
  options: { parseMode?: 'HTML'; keyboard?: InlineKeyboardMarkup } = {}
): Promise<void> {
  await clearPreviewMessage(ctx, draft);

  const keyboard: InlineKeyboardMarkup = options.keyboard ?? {
    inline_keyboard: [[{ text: t.back, callback_data: CB.back }]],
  };

  await editOrSendMenuMessage(ctx, draft, text, keyboard, {
    parseMode: options.parseMode,
  });
}

function buildDescriptionEditKeyboard(description: string): InlineKeyboardMarkup {
  const keyboard = {
    inline_keyboard: [
      ...(description.length <= MAX_COPY_TEXT_LENGTH
        ? [
            [
              {
                text: t.copyDescriptionButton,
                copy_text: { text: description },
              },
            ],
          ]
        : []),
      [{ text: t.leaveDescriptionButton, callback_data: CB.back }],
    ],
  };

  return keyboard as unknown as InlineKeyboardMarkup;
}

async function showOptions(
  ctx: Context,
  draft: DraftLean,
  text: string,
  keyboard: InlineKeyboardMarkup
): Promise<void> {
  await clearPreviewMessage(ctx, draft);
  await editOrSendMenuMessage(ctx, draft, text, keyboard);
}

function backRow(): { text: string; callback_data: string }[] {
  return [{ text: t.back, callback_data: CB.back }];
}

function chunk<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];

  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size));
  }

  return result;
}

function buildDateOptionsKeyboard(
  options: ReturnType<typeof getDateOptions>
): InlineKeyboardMarkup {
  const rows: InlineKeyboardMarkup['inline_keyboard'] = chunk(options, 2).map((row) =>
    row.map((option) => ({
      text: option.label,
      callback_data: `${CB.setDatePrefix}${option.date}`,
    }))
  );

  rows.push(backRow());

  return { inline_keyboard: rows };
}

function buildTimeOptionsKeyboard(): InlineKeyboardMarkup {
  const rows: InlineKeyboardMarkup['inline_keyboard'] = chunk(getTimeOptions(), 5).map((row) =>
    row.map((time) => ({
      text: time,
      callback_data: `${CB.setTimePrefix}${time}`,
    }))
  );

  rows.push(backRow());

  return { inline_keyboard: rows };
}

function buildDistanceKeyboard(activityType: ActivityType): InlineKeyboardMarkup {
  const rows: InlineKeyboardMarkup['inline_keyboard'] = chunk(
    getActivityDistanceOptions(activityType).map((option, index) => ({
      text: option,
      callback_data: `${CB.setDistancePrefix}${index}`,
    })),
    3
  );

  rows.push(backRow());

  return { inline_keyboard: rows };
}

function buildSpeedKeyboard(activityType: ActivityType): InlineKeyboardMarkup {
  const rows: InlineKeyboardMarkup['inline_keyboard'] = chunk(
    getActivitySpeedOptions(activityType).map((option, index) => ({
      text: option,
      callback_data: `${CB.setSpeedPrefix}${index}`,
    })),
    4
  );

  rows.push(backRow());

  return { inline_keyboard: rows };
}

function buildActivityTypeKeyboard(
  currentType: ActivityType | null,
  allowedTypes: readonly ActivityType[],
  includeBack = true
): InlineKeyboardMarkup {
  const rows: InlineKeyboardMarkup['inline_keyboard'] = chunk(
    allowedTypes.map((type) => ({
      text: `${activityTypeLabel(type)}${type === currentType ? ' ✅' : ''}`,
      callback_data: `${CB.setActivityTypePrefix}${type}`,
    })),
    2
  );

  if (includeBack) {
    rows.push(backRow());
  }

  return { inline_keyboard: rows };
}

async function showActivityTypePrompt(
  ctx: Context,
  draft: DraftLean,
  includeBack: boolean,
  allowedTypes: readonly ActivityType[]
): Promise<void> {
  await showOptions(
    ctx,
    draft,
    t.activityTypeTitle,
    buildActivityTypeKeyboard(
      selectedActivityType(draft.activityType),
      allowedTypes,
      includeBack
    )
  );
}

function getMissingFields(draft: DraftLean): string[] {
  const missing: string[] = [];
  const activityType = normalizeActivityType(draft.activityType);

  if (!isActivityType(draft.activityType)) missing.push(t.buttonActivityType);
  if (!draft.date) missing.push(t.buttonDate);
  if (!draft.time) missing.push(t.buttonTime);
  if (!draft.distance) missing.push(t.buttonDistance);
  if (!draft.speed) missing.push(speedButtonLabel(activityType));
  if (!draft.startPlaceId) missing.push(t.buttonStartPlace);
  if (!draft.weatherPlaceId) missing.push(t.buttonWeatherPlace);
  if (!draft.photoKey) missing.push(t.buttonPicture);

  return missing;
}

async function loadDraftPlaces(
  startPlaceId: Types.ObjectId,
  weatherPlaceId: Types.ObjectId
): Promise<{ startPlace: PlaceLean; weatherPlace: PlaceLean } | null> {
  const places = await PlaceModel.find({
    _id: { $in: [startPlaceId, weatherPlaceId] },
  }).lean<PlaceLean[]>();
  const startPlace = places.find(
    (place) => String(place._id) === String(startPlaceId)
  );
  const weatherPlace = places.find(
    (place) => String(place._id) === String(weatherPlaceId)
  );

  if (!startPlace || !weatherPlace) {
    return null;
  }

  return { startPlace, weatherPlace };
}

async function tryGetWeather(
  community: CommunityLean,
  place: PlaceLean,
  startAt: Date
): Promise<{ weather: WeatherForecastLean | null; quotaExceeded: boolean }> {
  try {
    return {
      weather: await getWeatherForDate({ community, place, startAt }),
      quotaExceeded: false,
    };
  } catch (error) {
    logError('Не удалось получить погоду для объявления:', error);
    return {
      weather: null,
      quotaExceeded: error instanceof SharedQuotaExceededError,
    };
  }
}

function buildDraftCaption(args: {
  draft: DraftLean;
  community: ReadyCommunity;
  startAt: Date;
  startPlace: PlaceLean;
  weatherPlace: PlaceLean;
  username: string;
  weather: WeatherForecastLean | null;
  pollQuantity?: number;
}): string {
  return buildAnnouncementCaption({
    activityType: selectedActivityType(args.draft.activityType) ?? undefined,
    startAt: args.startAt,
    timezone: args.community.timezone,
    description: args.draft.description ?? null,
    distance: args.draft.distance ?? '',
    speed: args.draft.speed ?? '',
    startPlace: args.startPlace,
    weatherPlace: args.weatherPlace,
    leader: `@${args.username}`,
    pollQuantity: args.pollQuantity ?? 0,
    weather: weatherForecastToCaption(args.weather),
  });
}

async function runCallback(
  ctx: Context,
  handler: CallbackHandler,
  errorText: string = dictionary.bot.unhandledError
): Promise<void> {
  try {
    const alertText = await handler();

    if (alertText) {
      await ctx.answerCbQuery(alertText, { show_alert: true }).catch(() => undefined);
    } else {
      await ctx.answerCbQuery().catch(() => undefined);
    }
  } catch (error) {
    logError('Ошибка сценария /rideon:', error);
    await ctx.answerCbQuery(errorText, { show_alert: true }).catch(() => undefined);
  }
}

async function findDraftAndCommunity(
  ctx: Context
): Promise<{ draft: DraftLean; community: ReadyCommunity } | null> {
  const from = ctx.from;

  if (!from) {
    return null;
  }

  const draft = await getDraftForUser(from.id);

  if (!draft) {
    return null;
  }

  const community = await getCommunity(draft.communityId);

  if (!community) {
    return null;
  }

  return { draft, community };
}

async function startDraft(
  ctx: Context,
  fromId: number,
  community: ReadyCommunity
): Promise<void> {
  const chatId = chatIdOf(ctx);

  if (!chatId) {
    return;
  }

  const oldDraft = await DraftModel.findOne({ telegramUserId: fromId }).lean<DraftLean>();

  if (oldDraft) {
    await deleteMessageSafe(ctx, chatId, oldDraft.menuMessageId);
    await deleteMessageSafe(ctx, chatId, oldDraft.previewMessageId);
    await DraftModel.deleteOne({ _id: oldDraft._id });
  }

  const created = await DraftModel.create({
    telegramUserId: fromId,
    communityId: community._id,
    activityType: null,
    menuMessageId: callbackMessageId(ctx),
  });
  const draft = await DraftModel.findOne({ _id: created._id }).lean<DraftLean>();

  if (!draft) {
    return;
  }

  await UserModel.updateOne(
    { telegramId: fromId },
    { $set: { lastCommunityId: community._id } }
  );
  await showMenu(ctx, draft);
}

export async function startEditingDraft(
  ctx: Context,
  announcementId: string
): Promise<string | null> {
  const from = ctx.from;
  const chatId = chatIdOf(ctx);

  if (
    !from ||
    !chatId ||
    !Types.ObjectId.isValid(announcementId)
  ) {
    return dictionary.bot.edit.unavailable;
  }

  const announcement = await AnnouncementModel.findOne({
    _id: announcementId,
    authorTelegramId: from.id,
    status: 'published',
    startAt: { $gt: new Date() },
  }).lean<AnnouncementLean>();

  if (!announcement) {
    return dictionary.bot.edit.unavailable;
  }

  const community = await getCommunity(announcement.communityId);

  if (!community) {
    return dictionary.bot.edit.unavailable;
  }

  if (!getCommunityKeys(community).canCreateAnnouncement) {
    return t.setupMissing;
  }

  const oldDraft = await DraftModel.findOne({ telegramUserId: from.id }).lean<DraftLean>();

  if (oldDraft) {
    await deleteMessageSafe(ctx, chatId, oldDraft.menuMessageId);
    await deleteMessageSafe(ctx, chatId, oldDraft.previewMessageId);
    await DraftModel.deleteOne({ _id: oldDraft._id });
  }

  const allowedTypes = getCommunityActivityTypes(community);
  const initialType =
    isActivityType(announcement.activityType) &&
    allowedTypes.includes(announcement.activityType)
      ? announcement.activityType
      : null;
  const created = await DraftModel.create({
    telegramUserId: from.id,
    communityId: community._id,
    activityType: initialType,
    date: toLocalDate(announcement.startAt, community.timezone),
    time: toLocalTime(announcement.startAt, community.timezone),
    distance: announcement.distance,
    speed: announcement.speed,
    description: announcement.description,
    photoKey: announcement.photoKey,
    trackId: announcement.trackId ?? null,
    startPlaceId: announcement.startPlaceId,
    weatherPlaceId: announcement.weatherPlaceId,
    editingAnnouncementId: announcement._id,
    menuMessageId: callbackMessageId(ctx),
  });
  const draft = await DraftModel.findOne({ _id: created._id }).lean<DraftLean>();

  if (!draft) {
    return t.notActual;
  }

  await UserModel.updateOne(
    { telegramId: from.id },
    { $set: { lastCommunityId: community._id } }
  );
  await showMenu(ctx, draft);

  return null;
}

async function handleCommunitySelection(ctx: Context): Promise<string | null> {
  const from = ctx.from;
  const matched = matchValue(ctx);

  if (!from || !matched || !Types.ObjectId.isValid(matched)) {
    return t.notActual;
  }

  if (!from.username) {
    return t.usernameRequired;
  }

  const community = await CommunityModel.findOne({
    _id: matched,
    isActive: true,
  }).lean<CommunityLean>();

  if (!community) {
    return t.notActual;
  }

  const subscribedPromise = checkChannelMembership(community.channelId, from.id);
  const discussionLinkPromise = checkCommunityDiscussionLink(community, ctx.botInfo.id);
  const subscribed = await subscribedPromise;

  if (!subscribed) {
    return t.noChannels;
  }

  if (!getCommunityKeys(community).canCreateAnnouncement || !community.timezone) {
    return t.setupMissing;
  }

  const readyCommunity = community as ReadyCommunity;
  const isOwner = readyCommunity.ownerTelegramId === from.id;

  if (!isOwner) {
    const count = await countUserAnnouncementsToday(from.id, readyCommunity.timezone);

    if (count >= env.MAX_ANNOUNCEMENTS_PER_DAY) {
      return t.limitReached(env.MAX_ANNOUNCEMENTS_PER_DAY);
    }
  }

  const discussionCheck = await discussionLinkPromise;

  if (discussionCheck !== 'ok' && discussionCheck !== 'error' && !isOwner) {
    return t.discussionUnavailableForUser;
  }

  if (discussionCheck === 'no_link') {
    return t.discussionLinkMissing;
  }

  if (discussionCheck === 'mismatch') {
    return t.discussionLinkMismatch;
  }

  if (discussionCheck === 'bot_not_admin') {
    return t.discussionBotNotAdmin;
  }

  if (discussionCheck !== 'ok') {
    return t.discussionLinkError;
  }

  await startDraft(ctx, from.id, readyCommunity);

  return null;
}

function formatTemplateDate(announcement: AnnouncementLean): string {
  const date = DateTime.fromJSDate(announcement.startAt)
    .setZone(announcement.timezone)
    .setLocale('ru');

  return date.isValid ? date.toFormat('dd.MM.yyyy') : '—';
}

function buildTemplateButtonLabel(announcement: AnnouncementLean): string {
  const typeLabel = isActivityType(announcement.activityType)
    ? activityTypeLabel(announcement.activityType)
    : '—';

  return `${formatTemplateDate(announcement)} · ${typeLabel} · ${announcement.distance}`;
}

async function showTemplatePicker(
  ctx: Context,
  draft: DraftLean,
  community: CommunityLean
): Promise<boolean> {
  const templates = await listFinishedAnnouncementsForTemplate(
    draft.telegramUserId,
    getCommunityActivityTypes(community)
  );

  if (!templates.length) {
    return false;
  }

  const keyboard: InlineKeyboardMarkup = {
    inline_keyboard: [
      ...templates.map((announcement) => [
        {
          text: t.templateUseButton(buildTemplateButtonLabel(announcement)),
          callback_data: `${CB.setTemplatePrefix}${String(announcement._id)}`,
        },
        {
          text: t.templateDeleteButton,
          callback_data: `${CB.deleteTemplatePrefix}${String(announcement._id)}`,
        },
      ]),
      backRow(),
    ],
  };

  await showOptions(ctx, draft, `${t.templateTitle}\n\n${t.templateHint}`, keyboard);

  return true;
}

async function handleTemplateList(ctx: Context): Promise<string | null> {
  const from = ctx.from;

  if (!from) {
    return null;
  }

  const draft = await getDraftForUser(from.id);

  if (!draft) {
    return t.draftNotFound;
  }

  if (draft.editingAnnouncementId) {
    return t.notActual;
  }

  const community = await getCommunity(draft.communityId);

  if (!community) {
    return t.draftNotFound;
  }

  const shown = await showTemplatePicker(ctx, draft, community);

  return shown ? null : t.templateNone;
}

async function handleTemplateDelete(ctx: Context): Promise<string | null> {
  const from = ctx.from;
  const matched = matchValue(ctx);

  if (!from || !matched || !Types.ObjectId.isValid(matched)) {
    return t.notActual;
  }

  const draft = await getDraftForUser(from.id);

  if (!draft) {
    return t.draftNotFound;
  }

  if (draft.editingAnnouncementId) {
    return t.notActual;
  }

  const community = await getCommunity(draft.communityId);

  if (!community) {
    return t.draftNotFound;
  }

  const source = await AnnouncementModel.findOne({
    _id: matched,
    authorTelegramId: from.id,
    status: 'finished',
  }).lean<AnnouncementLean>();

  if (!source) {
    return t.templateNotFound;
  }

  await hideFinishedAnnouncementFromTemplates(from.id, source._id);

  const shown = await showTemplatePicker(ctx, draft, community);

  if (!shown) {
    await showMenu(ctx, draft);
  }

  return t.templateRemoved;
}

async function handleTemplateSelection(ctx: Context): Promise<string | null> {
  const from = ctx.from;
  const matched = matchValue(ctx);

  if (!from || !matched || !Types.ObjectId.isValid(matched)) {
    return t.notActual;
  }

  const draft = await getDraftForUser(from.id);

  if (!draft) {
    return t.draftNotFound;
  }

  if (draft.editingAnnouncementId) {
    return t.notActual;
  }

  const community = await getCommunity(draft.communityId);

  if (!community) {
    return t.draftNotFound;
  }

  const source = await AnnouncementModel.findOne({
    _id: matched,
    authorTelegramId: from.id,
    status: 'finished',
  }).lean<AnnouncementLean>();

  if (
    !source ||
    !isActivityType(source.activityType) ||
    !getCommunityActivityTypes(community).includes(source.activityType)
  ) {
    return t.templateNotFound;
  }

  let photoKey: string;

  try {
    photoKey = await copyAnnouncementPhotoToDraft(source.photoKey, String(draft._id));
  } catch (error) {
    logError('Не удалось скопировать фото шаблона:', error);
    return t.photoUploadError;
  }

  const fields = buildTemplateDraftFields(source, photoKey);
  await saveDraftFields(draft._id, fields);
  Object.assign(draft, fields);
  await showMenu(ctx, draft);

  return t.templateApplied;
}

async function handleDateOptions(ctx: Context): Promise<string | null> {
  const found = await findDraftAndCommunity(ctx);

  if (!found) {
    return t.draftNotFound;
  }

  const options = getDateOptions(new Date(), found.community.timezone);

  await showOptions(
    ctx,
    found.draft,
    t.dateTitle,
    buildDateOptionsKeyboard(options)
  );

  return null;
}

async function handleTimeOptions(ctx: Context): Promise<string | null> {
  const found = await findDraftAndCommunity(ctx);

  if (!found) {
    return t.draftNotFound;
  }

  await showOptions(ctx, found.draft, t.timeTitle, buildTimeOptionsKeyboard());

  return null;
}

async function handleDistanceOptions(ctx: Context): Promise<string | null> {
  const found = await findDraftAndCommunity(ctx);

  if (!found) {
    return t.draftNotFound;
  }

  await showOptions(
    ctx,
    found.draft,
    t.distanceTitle,
    buildDistanceKeyboard(normalizeActivityType(found.draft.activityType))
  );

  return null;
}

async function handleSpeedOptions(ctx: Context): Promise<string | null> {
  const found = await findDraftAndCommunity(ctx);

  if (!found) {
    return t.draftNotFound;
  }

  const activityType = normalizeActivityType(found.draft.activityType);

  await showOptions(
    ctx,
    found.draft,
    activityType === 'run' ? t.speedTitleRun : t.speedTitle,
    buildSpeedKeyboard(activityType)
  );

  return null;
}

async function handleActivityTypeOptions(ctx: Context): Promise<string | null> {
  const found = await findDraftAndCommunity(ctx);

  if (!found) {
    return t.draftNotFound;
  }

  await showActivityTypePrompt(
    ctx,
    found.draft,
    selectedActivityType(found.draft.activityType) !== null,
    getCommunityActivityTypes(found.community)
  );

  return null;
}

async function handleSetActivityType(ctx: Context): Promise<string | null> {
  const value = matchValue(ctx);
  const found = await findDraftAndCommunity(ctx);

  if (!found) {
    return t.draftNotFound;
  }

  const allowedTypes = getCommunityActivityTypes(found.community);

  if (!isActivityType(value) || !allowedTypes.includes(value)) {
    return t.notActual;
  }

  const currentType = selectedActivityType(found.draft.activityType);
  const currentGroup = currentType ? getActivityOptionGroup(currentType) : 'cycling';
  const resetOptions = currentGroup !== getActivityOptionGroup(value);

  if (value !== currentType) {
    await saveDraftFields(found.draft._id, {
      activityType: value,
      ...(resetOptions ? { distance: null, speed: null } : {}),
    });
    found.draft.activityType = value;

    if (resetOptions) {
      found.draft.distance = null;
      found.draft.speed = null;
    }
  }

  await showMenu(ctx, found.draft);

  return null;
}

async function handleSetDate(ctx: Context): Promise<string | null> {
  const from = ctx.from;
  const value = matchValue(ctx);
  const found = await findDraftAndCommunity(ctx);

  if (!from || !found) {
    return t.draftNotFound;
  }

  if (!value) {
    return t.notActual;
  }

  const community = found.community;
  const draft = found.draft;
  const options = getDateOptions(new Date(), community.timezone);

  if (!options.some((option) => option.date === value)) {
    await showMenu(ctx, draft);
    return t.notActual;
  }

  if (draft.time) {
    const candidate = buildStartAt(value, draft.time, community.timezone);

    if (isStartPassed(candidate)) {
      return t.startPassed;
    }
  }

  draft.date = value;
  await saveDraftFields(draft._id, { date: value });
  await showMenu(ctx, draft);

  return null;
}

async function handleSetTime(ctx: Context): Promise<string | null> {
  const value = matchValue(ctx);
  const found = await findDraftAndCommunity(ctx);

  if (!found) {
    return t.draftNotFound;
  }

  if (!value || !getTimeOptions().includes(value)) {
    return t.notActual;
  }

  const { draft, community } = found;

  if (draft.date) {
    const candidate = buildStartAt(draft.date, value, community.timezone);

    if (isStartPassed(candidate)) {
      return t.startPassed;
    }
  }

  draft.time = value;
  await saveDraftFields(draft._id, { time: value });
  await showMenu(ctx, draft);

  return null;
}

async function handleSetDistance(ctx: Context): Promise<string | null> {
  const value = matchValue(ctx);
  const found = await findDraftAndCommunity(ctx);

  if (!found) {
    return t.draftNotFound;
  }

  const options = getActivityDistanceOptions(
    normalizeActivityType(found.draft.activityType)
  );
  const option = value === undefined ? undefined : options[Number(value)];

  if (!option) {
    return t.notActual;
  }

  found.draft.distance = option;
  await saveDraftFields(found.draft._id, { distance: option });
  await showMenu(ctx, found.draft);

  return null;
}

async function handleSetSpeed(ctx: Context): Promise<string | null> {
  const value = matchValue(ctx);
  const found = await findDraftAndCommunity(ctx);

  if (!found) {
    return t.draftNotFound;
  }

  const options = getActivitySpeedOptions(
    normalizeActivityType(found.draft.activityType)
  );
  const option = value === undefined ? undefined : options[Number(value)];

  if (!option) {
    return t.notActual;
  }

  found.draft.speed = option;
  await saveDraftFields(found.draft._id, { speed: option });
  await showMenu(ctx, found.draft);

  return null;
}

async function handlePicturePrompt(ctx: Context): Promise<string | null> {
  const found = await findDraftAndCommunity(ctx);

  if (!found) {
    return t.draftNotFound;
  }

  await saveDraftFields(found.draft._id, { step: 'picture' });
  found.draft.step = 'picture';
  await showPrompt(ctx, found.draft, t.picturePrompt);

  return null;
}

async function handleTrackPrompt(ctx: Context): Promise<string | null> {
  const found = await findDraftAndCommunity(ctx);

  if (!found) {
    return t.draftNotFound;
  }

  await saveDraftFields(found.draft._id, { step: 'track' });
  found.draft.step = 'track';
  await showPrompt(ctx, found.draft, t.trackPrompt);

  return null;
}

async function handleDescriptionPrompt(ctx: Context): Promise<string | null> {
  const found = await findDraftAndCommunity(ctx);

  if (!found) {
    return t.draftNotFound;
  }

  await saveDraftFields(found.draft._id, { step: 'description' });
  found.draft.step = 'description';

  const existingDescription = found.draft.description?.trim();

  if (existingDescription) {
    const hint =
      existingDescription.length > MAX_COPY_TEXT_LENGTH
        ? `\n\n${t.descriptionCopyTooLong}`
        : `\n\n${t.descriptionCopyHint}`;

    await showPrompt(
      ctx,
      found.draft,
      `${t.descriptionCurrentLabel}\n<pre>${escapeHtml(existingDescription)}</pre>\n\n${t.descriptionExistingHint}${hint}`,
      {
        parseMode: 'HTML',
        keyboard: buildDescriptionEditKeyboard(existingDescription),
      }
    );
  } else {
    await showPrompt(ctx, found.draft, t.descriptionPrompt);
  }

  return null;
}

async function handleBack(ctx: Context): Promise<string | null> {
  const found = await findDraftAndCommunity(ctx);

  if (!found) {
    return t.draftNotFound;
  }

  if (found.draft.step) {
    await saveDraftFields(found.draft._id, { step: null });
    found.draft.step = null;
  }

  await showMenu(ctx, found.draft);

  return null;
}

async function handleSummary(ctx: Context): Promise<string | null> {
  const from = ctx.from;
  const found = await findDraftAndCommunity(ctx);

  if (!from || !found) {
    return t.draftNotFound;
  }

  if (!from.username) {
    return t.usernameRequired;
  }

  const missing = getMissingFields(found.draft);

  if (missing.length) {
    return t.missingFields(missing.join(', '));
  }

  const { draft, community } = found;

  const selectedType = selectedActivityType(draft.activityType);

  if (!selectedType || !getCommunityActivityTypes(community).includes(selectedType)) {
    return t.activityTypeNotAllowed;
  }

  const { date, time, distance, speed, startPlaceId, weatherPlaceId, photoKey } = draft;

  if (!date || !time || !distance || !speed || !startPlaceId || !weatherPlaceId || !photoKey) {
    return t.missingFields(getMissingFields(draft).join(', '));
  }

  if (!getCommunityKeys(community).canCreateAnnouncement) {
    return t.setupMissing;
  }

  const startAt = buildStartAt(date, time, community.timezone);

  if (isStartPassed(startAt)) {
    return t.startPassed;
  }

  const places = await loadDraftPlaces(startPlaceId, weatherPlaceId);

  if (!places) {
    return t.previewError;
  }

  const weatherResult = await tryGetWeather(community, places.weatherPlace, startAt);
  const weather = weatherResult.weather;
  const pollQuantity = draft.editingAnnouncementId
    ? await countParticipants(draft.editingAnnouncementId)
    : 0;
  const caption = buildDraftCaption({
    draft,
    community,
    startAt,
    startPlace: places.startPlace,
    weatherPlace: places.weatherPlace,
    username: from.username,
    weather,
    pollQuantity,
  });

  if (caption.length > MAX_CAPTION_LENGTH) {
    return t.captionTooLong;
  }

  await clearPreviewMessage(ctx, draft);

  try {
    const photo = await getStorageObject(photoKey);
    const preview = await withTelegramRetry(() =>
      sendTelegramPhoto({
        chatId: from.id,
        photo,
        filename: 'photo.jpg',
        contentType: 'image/jpeg',
        caption,
        parseMode: 'HTML',
        replyMarkup: {
          inline_keyboard: [
            [
              {
                text: draft.editingAnnouncementId ? t.buttonSaveChanges : t.buttonPublish,
                callback_data: CB.publish,
              },
              { text: t.buttonEdit, callback_data: CB.previewEdit },
            ],
          ],
        },
      })
    );

    draft.previewMessageId = preview.message_id;
    await saveDraftFields(draft._id, { previewMessageId: preview.message_id });
  } catch (error) {
    logError('Не удалось отправить предпросмотр /rideon:', error);
    return t.previewError;
  }

  if (weatherResult.quotaExceeded) {
    await ctx.reply(t.weatherQuotaExceeded).catch(() => undefined);
  }

  return null;
}

async function handlePreviewEdit(ctx: Context): Promise<string | null> {
  const found = await findDraftAndCommunity(ctx);

  if (!found) {
    return t.draftNotFound;
  }

  const chatId = chatIdOf(ctx);
  const previewMessageId = callbackMessageId(ctx) ?? found.draft.previewMessageId;

  if (chatId) {
    await deleteMessageSafe(ctx, chatId, previewMessageId);
  }

  await saveDraftFields(found.draft._id, { previewMessageId: null });
  found.draft.previewMessageId = null;
  await showMenu(ctx, found.draft);

  return null;
}

async function saveEditedAnnouncement(args: {
  ctx: Context;
  from: { id: number; username: string };
  draft: DraftLean;
  community: ReadyCommunity;
  existing: AnnouncementLean;
  startAt: Date;
  weather: WeatherForecastLean | null;
  quotaExceeded: boolean;
}): Promise<string | null> {
  const { ctx, from, draft, community, existing, startAt, weather, quotaExceeded } = args;
  const photoKey = draft.photoKey!;
  const photoChanged = photoKey !== existing.photoKey;
  const nextTrackId = draft.trackId ?? null;
  const trackChanged = String(nextTrackId ?? '') !== String(existing.trackId ?? '');
  let nextPhotoKey = existing.photoKey;
  let photo: Buffer | null = null;
  let createdPublicPhotoKey: string | null = null;

  try {
    if (photoChanged) {
      photo = await getStorageObject(photoKey);
      nextPhotoKey = publicAnnouncementPhotoStorageKey(String(draft._id));
      createdPublicPhotoKey =
        nextPhotoKey !== existing.photoKey ? nextPhotoKey : null;
      await putStorageObject({
        key: nextPhotoKey,
        body: photo,
        contentType: 'image/jpeg',
        cacheControl: PUBLIC_CACHE_CONTROL,
      });
    }

    if (trackChanged && nextTrackId) {
      await promoteTrackMedia(nextTrackId);
    }
  } catch (error) {
    logError('Не удалось подготовить медиа для изменения объявления:', error);

    if (createdPublicPhotoKey) {
      await deleteStorageObject(createdPublicPhotoKey).catch((cleanupError: unknown) =>
        logError('Не удалось удалить новое фото после ошибки:', cleanupError)
      );
    }

    return t.editError;
  }

  const update: Record<string, unknown> = {
    authorUsername: from.username,
    activityType: normalizeActivityType(draft.activityType),
    trackId: nextTrackId,
    startAt,
    timezone: community.timezone,
    distance: draft.distance!,
    speed: draft.speed!,
    description: draft.description,
    photoKey: nextPhotoKey,
    startPlaceId: draft.startPlaceId!,
    weatherPlaceId: draft.weatherPlaceId!,
    weather: buildWeatherSnapshot(weather),
  };

  if (trackChanged) {
    update.trackMessageId = null;
  }

  let updated: AnnouncementLean | null;

  try {
    updated = await AnnouncementModel.findOneAndUpdate(
      {
        _id: existing._id,
        authorTelegramId: from.id,
        status: 'published',
        startAt: { $gt: new Date() },
      },
      { $set: update },
      { returnDocument: 'after' }
    ).lean<AnnouncementLean>();
  } catch (error) {
    logError('Не удалось сохранить изменённое объявление:', error);

    if (createdPublicPhotoKey) {
      await deleteStorageObject(createdPublicPhotoKey).catch((cleanupError: unknown) =>
        logError('Не удалось удалить новое фото после ошибки:', cleanupError)
      );
    }

    return t.editError;
  }

  if (!updated) {
    if (createdPublicPhotoKey) {
      await deleteStorageObject(createdPublicPhotoKey).catch((cleanupError: unknown) =>
        logError('Не удалось удалить новое фото после ошибки:', cleanupError)
      );
    }

    return dictionary.bot.edit.unavailable;
  }

  try {
    if (photoChanged) {
      const caption = await getAnnouncementCaption(updated);

      try {
        await withTelegramRetry(() =>
          editTelegramPhoto({
            chatId: community.channelId,
            messageId: existing.channelMessageId,
            photo: photo!,
            filename: 'photo.jpg',
            contentType: 'image/jpeg',
            caption,
            parseMode: 'HTML',
          })
        );
      } catch (error) {
        if (!isMessageNotModified(error)) {
          throw error;
        }
      }
    } else {
      await updateAnnouncementChannelCaption(existing._id);
    }
  } catch (error) {
    logError('Не удалось обновить сообщение объявления в канале:', error);
    return t.editError;
  }

  await updateAnnouncementWeatherMessage(existing._id).catch((error: unknown) =>
    logError('Не удалось обновить сообщение о погоде:', error)
  );

  if (trackChanged) {
    let trackMessageSent = false;

    if (updated.trackId && updated.discussionMessageId) {
      try {
        await createTrackMessage({
          discussionChatId: community.discussionChatId,
          discussionMessageId: updated.discussionMessageId,
          announcement: updated,
        });
        trackMessageSent = true;
      } catch (error) {
        logError('Не удалось отправить новое сообщение с треком:', error);
      }
    }

    if (
      existing.trackMessageId &&
      (!updated.trackId || trackMessageSent)
    ) {
      await bot.telegram
        .deleteMessage(community.discussionChatId, existing.trackMessageId)
        .catch((error: unknown) =>
          logError('Не удалось удалить старое сообщение с треком:', error)
        );
    }
  }

  if (photoChanged) {
    const keysToDelete = new Set([photoKey]);

    if (existing.photoKey !== nextPhotoKey) {
      keysToDelete.add(existing.photoKey);
    }

    for (const key of keysToDelete) {
      await deleteStorageObject(key).catch((error: unknown) =>
        logError('Не удалось удалить старое фото после изменения:', error)
      );
    }
  }

  const chatId = chatIdOf(ctx);

  if (chatId) {
    const messageIds = new Set<number>();

    if (draft.menuMessageId) messageIds.add(draft.menuMessageId);
    if (draft.previewMessageId) messageIds.add(draft.previewMessageId);

    const callbackMessage = callbackMessageId(ctx);

    if (callbackMessage) messageIds.add(callbackMessage);

    for (const messageId of messageIds) {
      await deleteMessageSafe(ctx, chatId, messageId);
    }
  }

  await DraftModel.deleteOne({ _id: draft._id }).catch((error: unknown) =>
    logError('Не удалось удалить черновик после изменения:', error)
  );

  const channelLabel = community.channelUsername
    ? ` в @${community.channelUsername}`
    : '';

  await ctx.telegram
    .sendMessage(from.id, t.edited(channelLabel))
    .catch((error: unknown) =>
      logError('Не удалось отправить подтверждение изменения:', error)
    );

  if (quotaExceeded) {
    await ctx.reply(t.weatherQuotaExceeded).catch(() => undefined);
  }

  await enqueueVkSyncForAnnouncement(existing._id, 'upsert');
  await enqueueTelegramRepostForAnnouncement(existing._id, 'upsert');

  return null;
}

async function handlePublish(ctx: Context): Promise<string | null> {
  const from = ctx.from;
  const found = await findDraftAndCommunity(ctx);

  if (!from || !found) {
    return t.draftNotFound;
  }

  if (!from.username) {
    return t.usernameRequired;
  }

  const { draft, community } = found;
  const missing = getMissingFields(draft);

  if (missing.length) {
    return t.missingFields(missing.join(', '));
  }

  const selectedType = selectedActivityType(draft.activityType);

  if (!selectedType || !getCommunityActivityTypes(community).includes(selectedType)) {
    return t.activityTypeNotAllowed;
  }

  const { date, time, distance, speed, startPlaceId, weatherPlaceId, photoKey } = draft;

  if (!date || !time || !distance || !speed || !startPlaceId || !weatherPlaceId || !photoKey) {
    return t.missingFields(getMissingFields(draft).join(', '));
  }

  if (!getCommunityKeys(community).canCreateAnnouncement) {
    return t.setupMissing;
  }

  let existing: AnnouncementLean | null = null;

  if (draft.editingAnnouncementId) {
    existing = await AnnouncementModel.findOne({
      _id: draft.editingAnnouncementId,
      authorTelegramId: from.id,
      communityId: community._id,
    }).lean<AnnouncementLean>();

    if (
      !existing ||
      existing.status !== 'published' ||
      existing.startAt.getTime() <= Date.now()
    ) {
      return dictionary.bot.edit.unavailable;
    }
  }

  const isOwner = community.ownerTelegramId === from.id;

  if (!existing && !isOwner) {
    const count = await countUserAnnouncementsToday(from.id, community.timezone);

    if (count >= env.MAX_ANNOUNCEMENTS_PER_DAY) {
      return t.limitReached(env.MAX_ANNOUNCEMENTS_PER_DAY);
    }
  }

  const startAt = buildStartAt(date, time, community.timezone);

  if (isStartPassed(startAt)) {
    return t.startPassed;
  }

  const places = await loadDraftPlaces(startPlaceId, weatherPlaceId);

  if (!places) {
    return t.publishError;
  }

  const weatherResult = await tryGetWeather(community, places.weatherPlace, startAt);
  const weather = weatherResult.weather;
  const pollQuantity = existing ? await countParticipants(existing._id) : 0;
  const caption = buildDraftCaption({
    draft,
    community,
    startAt,
    startPlace: places.startPlace,
    weatherPlace: places.weatherPlace,
    username: from.username,
    weather,
    pollQuantity,
  });

  if (caption.length > MAX_CAPTION_LENGTH) {
    return t.captionTooLong;
  }

  if (existing) {
    return saveEditedAnnouncement({
      ctx,
      from: { id: from.id, username: from.username },
      draft,
      community,
      existing,
      startAt,
      weather,
      quotaExceeded: weatherResult.quotaExceeded,
    });
  }

  const chatId = chatIdOf(ctx);
  let channelMessageId: number | null = null;
  let publicPhotoKey: string | null = null;
  let publishedAnnouncementId: Types.ObjectId | null;

  try {
    const photo = await getStorageObject(photoKey);
    const announcementPhotoKey = publicAnnouncementPhotoStorageKey(String(draft._id));

    await putStorageObject({
      key: announcementPhotoKey,
      body: photo,
      contentType: 'image/jpeg',
      cacheControl: PUBLIC_CACHE_CONTROL,
    });
    publicPhotoKey = announcementPhotoKey;

    if (draft.trackId) {
      await promoteTrackMedia(draft.trackId);
    }

    const message = await withTelegramRetry(() =>
      sendTelegramPhoto({
        chatId: community.channelId,
        photo,
        filename: 'photo.jpg',
        contentType: 'image/jpeg',
        caption,
        parseMode: 'HTML',
      })
    );

    channelMessageId = message.message_id;

    const created = await AnnouncementModel.create({
      communityId: community._id,
      authorTelegramId: from.id,
      authorUsername: from.username,
      activityType: normalizeActivityType(draft.activityType),
      trackId: draft.trackId,
      startAt,
      timezone: community.timezone,
      distance,
      speed,
      description: draft.description,
      photoKey: announcementPhotoKey,
      startPlaceId,
      weatherPlaceId,
      weather: buildWeatherSnapshot(weather),
      channelMessageId,
    });
    publishedAnnouncementId = created._id;
  } catch (error) {
    logError('Не удалось опубликовать объявление:', error);

    if (channelMessageId) {
      await deleteMessageSafe(ctx, community.channelId, channelMessageId);
    }

    if (publicPhotoKey) {
      await deleteStorageObject(publicPhotoKey).catch((cleanupError: unknown) =>
        logError('Не удалось удалить фото после ошибки публикации:', cleanupError)
      );
    }

    return t.publishError;
  }

  if (publishedAnnouncementId) {
    await enqueueVkSyncForAnnouncement(publishedAnnouncementId, 'upsert');
    await enqueueTelegramRepostForAnnouncement(publishedAnnouncementId, 'upsert');
  }

  await deleteStorageObject(photoKey).catch((error: unknown) =>
    logError('Не удалось удалить черновое фото после публикации:', error)
  );

  if (chatId) {
    const messageIds = new Set<number>();

    if (draft.menuMessageId) messageIds.add(draft.menuMessageId);
    if (draft.previewMessageId) messageIds.add(draft.previewMessageId);

    const callbackMessage = callbackMessageId(ctx);

    if (callbackMessage) messageIds.add(callbackMessage);

    for (const messageId of messageIds) {
      await deleteMessageSafe(ctx, chatId, messageId);
    }
  }

  await DraftModel.deleteOne({ _id: draft._id }).catch((error: unknown) =>
    logError('Не удалось удалить черновик после публикации:', error)
  );

  const channelLabel = community.channelUsername
    ? ` в @${community.channelUsername}`
    : '';

  await ctx.telegram
    .sendMessage(from.id, t.published(channelLabel))
    .catch((error: unknown) =>
      logError('Не удалось отправить подтверждение публикации:', error)
    );

  if (weatherResult.quotaExceeded) {
    await ctx.reply(t.weatherQuotaExceeded).catch(() => undefined);
  }

  return null;
}

export function registerRideon(): void {
  bot.command('rideon', async (ctx) => {
    try {
      const from = ctx.from;

      if (!from) {
        return;
      }

      await upsertTelegramUser(from);
      await setPendingAction(from.id, null);

      if (!from.username) {
        await ctx.reply(t.usernameRequired);
        return;
      }

      const communities = await CommunityModel.find({ isActive: true })
        .sort({ createdAt: 1 })
        .lean<CommunityLean[]>();
      const checks = await Promise.all(
        communities.map(async (community) => ({
          community,
          subscribed: await checkChannelMembership(community.channelId, from.id),
        }))
      );
      const user = await UserModel.findOne({ telegramId: from.id }).lean();
      const lastCommunityId = user?.lastCommunityId
        ? String(user.lastCommunityId)
        : null;
      const accessible = checks
        .filter((item) => item.subscribed)
        .map((item) => item.community);

      accessible.sort((left, right) => {
        if (lastCommunityId && String(left._id) === lastCommunityId) {
          return -1;
        }

        if (lastCommunityId && String(right._id) === lastCommunityId) {
          return 1;
        }

        return 0;
      });

      if (!accessible.length) {
        await ctx.reply(t.noChannels);
        return;
      }

      const inline_keyboard = accessible.map((community) => [
        {
          text: community.channelUsername
            ? `${community.title} (@${community.channelUsername})`
            : community.title,
          callback_data: `${CB.communityPrefix}${String(community._id)}`,
        },
      ]);

      await ctx.reply(t.chooseChannel, { reply_markup: { inline_keyboard } });
    } catch (error) {
      logError('Ошибка команды /rideon:', error);
      await ctx.reply(dictionary.bot.unhandledError).catch(() => undefined);
    }
  });

  bot.action(/^ride_community:(.+)$/, (ctx) =>
    runCallback(ctx, () => handleCommunitySelection(ctx))
  );
  bot.action(CB.templateList, (ctx) =>
    runCallback(ctx, () => handleTemplateList(ctx))
  );
  bot.action(/^ride_settemplate:(.+)$/, (ctx) =>
    runCallback(ctx, () => handleTemplateSelection(ctx))
  );
  bot.action(/^ride_deletetemplate:(.+)$/, (ctx) =>
    runCallback(ctx, () => handleTemplateDelete(ctx))
  );
  bot.action(CB.date, (ctx) => runCallback(ctx, () => handleDateOptions(ctx)));
  bot.action(CB.time, (ctx) => runCallback(ctx, () => handleTimeOptions(ctx)));
  bot.action(CB.activityType, (ctx) =>
    runCallback(ctx, () => handleActivityTypeOptions(ctx))
  );
  bot.action(CB.distance, (ctx) =>
    runCallback(ctx, () => handleDistanceOptions(ctx))
  );
  bot.action(CB.speed, (ctx) =>
    runCallback(ctx, () => handleSpeedOptions(ctx))
  );
  bot.action(/^ride_setdate:(.+)$/, (ctx) =>
    runCallback(ctx, () => handleSetDate(ctx))
  );
  bot.action(/^ride_settime:(.+)$/, (ctx) =>
    runCallback(ctx, () => handleSetTime(ctx))
  );
  bot.action(/^ride_settype:(.+)$/, (ctx) =>
    runCallback(ctx, () => handleSetActivityType(ctx))
  );
  bot.action(/^ride_setdistance:(.+)$/, (ctx) =>
    runCallback(ctx, () => handleSetDistance(ctx))
  );
  bot.action(/^ride_setspeed:(.+)$/, (ctx) =>
    runCallback(ctx, () => handleSetSpeed(ctx))
  );
  bot.action(CB.picture, (ctx) =>
    runCallback(ctx, () => handlePicturePrompt(ctx))
  );
  bot.action(CB.description, (ctx) =>
    runCallback(ctx, () => handleDescriptionPrompt(ctx))
  );
  bot.action(CB.track, (ctx) =>
    runCallback(ctx, () => handleTrackPrompt(ctx))
  );
  bot.action(CB.back, (ctx) => runCallback(ctx, () => handleBack(ctx)));
  bot.action(CB.summary, (ctx) =>
    runCallback(ctx, () => handleSummary(ctx), t.previewError)
  );
  bot.action(CB.previewEdit, (ctx) =>
    runCallback(ctx, () => handlePreviewEdit(ctx))
  );
  bot.action(CB.publish, (ctx) =>
    runCallback(ctx, () => handlePublish(ctx), t.publishError)
  );
}

export async function handleRideonDraftInput(ctx: Context): Promise<boolean> {
  const from = ctx.from;

  if (!from || !ctx.message || ctx.chat?.type !== 'private') {
    return false;
  }

  const draft = await getDraftForUser(from.id);

  if (
    !draft ||
    (draft.step !== 'description' &&
      draft.step !== 'picture' &&
      draft.step !== 'track')
  ) {
    return false;
  }

  if (draft.step === 'description') {
    const text = 'text' in ctx.message ? ctx.message.text : undefined;

    if (!text) {
      await ctx.reply(t.noDescription).catch(() => undefined);
      return true;
    }

    if (text.length > MAX_DESCRIPTION_LENGTH) {
      await ctx.reply(t.descriptionTooLong(MAX_DESCRIPTION_LENGTH)).catch(() => undefined);
      return true;
    }

    await saveDraftFields(draft._id, { description: text, step: null });
    draft.description = text;
    draft.step = null;
    await deleteMessageSafe(ctx, from.id, ctx.message.message_id);
    await showMenu(ctx, draft);
    return true;
  }

  if (draft.step === 'track') {
    const document =
      'document' in ctx.message ? ctx.message.document : undefined;

    if (!document) {
      await ctx.reply(t.trackFileRequired).catch(() => undefined);
      return true;
    }

    if (!document.file_name?.toLowerCase().endsWith('.gpx')) {
      await ctx.reply(t.trackBadFormat).catch(() => undefined);
      return true;
    }

    if (
      typeof document.file_size === 'number' &&
      document.file_size > MAX_TRACK_FILE_BYTES
    ) {
      await ctx.reply(t.trackTooLarge).catch(() => undefined);
      return true;
    }

    try {
      const buffer = await downloadTelegramFile(
        (fileId) => ctx.telegram.getFileLink(fileId),
        document.file_id,
        MAX_TRACK_FILE_BYTES
      );
      const track = await createTrackFromGpx({
        fileName: document.file_name ?? 'track.gpx',
        gpx: buffer,
      });

      await saveDraftFields(draft._id, { trackId: track._id, step: null });
      draft.trackId = track._id;
      draft.step = null;
      await deleteMessageSafe(ctx, from.id, ctx.message.message_id);
      await showMenu(ctx, draft);
    } catch (error) {
      logError('Не удалось сохранить трек /rideon:', error);
      await ctx
        .reply(error instanceof GpxParseError ? t.trackParseError : t.trackUploadError)
        .catch(() => undefined);
    }

    return true;
  }

  if (!('photo' in ctx.message) || !ctx.message.photo.length) {
    await ctx.reply(t.noPhoto).catch(() => undefined);
    return true;
  }

  const photos = ctx.message.photo;
  const largestPhoto = photos[photos.length - 1];

  if (!largestPhoto?.file_id) {
    await ctx.reply(t.noPhoto).catch(() => undefined);
    return true;
  }

  if (
    typeof largestPhoto.file_size === 'number' &&
    largestPhoto.file_size > MAX_PHOTO_FILE_BYTES
  ) {
    await ctx.reply(t.photoTooLarge).catch(() => undefined);
    return true;
  }

  try {
    const photo = await downloadTelegramFile(
      (fileId) => ctx.telegram.getFileLink(fileId),
      largestPhoto.file_id,
      MAX_PHOTO_FILE_BYTES
    );
    const photoKey = draftPhotoStorageKey(String(draft._id));

    await putStorageObject({
      key: photoKey,
      body: photo,
      contentType: 'image/jpeg',
      cacheControl: DRAFT_CACHE_CONTROL,
    });
    await saveDraftFields(draft._id, { photoKey, step: null });
    draft.photoKey = photoKey;
    draft.step = null;
    await deleteMessageSafe(ctx, from.id, ctx.message.message_id);
    await showMenu(ctx, draft);
  } catch (error) {
    logError('Не удалось сохранить фото /rideon:', error);
    await ctx.reply(t.photoUploadError).catch(() => undefined);
  }

  return true;
}

export async function refreshDraftMenuById(
  draftId: string | Types.ObjectId
): Promise<void> {
  const draft = await DraftModel.findById(draftId).lean<DraftLean>();

  if (!draft || !draft.menuMessageId || draft.step) {
    return;
  }

  const title = draft.editingAnnouncementId ? t.menuTitleEditing : t.menuTitle;

  try {
    await bot.telegram.editMessageText(
      draft.telegramUserId,
      draft.menuMessageId,
      undefined,
      title,
      { reply_markup: buildMenuKeyboard(draft) }
    );
  } catch (error) {
    if (!isMessageNotModified(error)) {
      logError('Не удалось обновить меню после выбора точки:', error);
    }
  }
}
