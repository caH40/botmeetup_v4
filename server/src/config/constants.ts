export const DATE_WINDOW_DAYS = 12;

/** Время старта: с 05:00 до 19:30 с шагом 30 минут. */
export const TIME_START_MINUTES = 5 * 60;
export const TIME_END_MINUTES = 19 * 60 + 30;
export const TIME_STEP_MINUTES = 30;

export const DRAFT_TTL_HOURS = 24;
export const WEATHER_TTL_DAYS_AFTER_DATE = 7;
export const MAX_PHOTO_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_TRACK_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_TRACK_POINTS = 600;

/** Окно расчёта максимального градиента по треку. */
export const TRACK_MAX_GRADE_WINDOW_METERS = 100;
export const TRACK_MIN_GRADE_WINDOW_METERS = 50;

/** Через сколько часов от старта обновлять прогноз (по возрастанию). */
export const WEATHER_FAST_REFRESH_HOURS = 48;
export const WEATHER_MEDIUM_REFRESH_HOURS = 120;
export const WEATHER_FAST_INTERVAL_HOURS = 1;
export const WEATHER_MEDIUM_INTERVAL_HOURS = 3;
export const WEATHER_SLOW_INTERVAL_HOURS = 12;

export const DISTANCE_OPTIONS = [
  '40км',
  '60км',
  '80км',
  '100км',
  '120км',
  '140км',
  '160км',
  '180км',
  '200км',
  '200+км',
  '300+км',
  '400+км',
] as const;

export const SPEED_OPTIONS = [
  '10км/ч',
  '15км/ч',
  '20км/ч',
  '25км/ч',
  '28км/ч',
  '30км/ч',
  '35км/ч',
  '40км/ч',
] as const;

export const ACTIVITY_TYPES = ['road', 'mtb', 'gravel', 'run', 'hiking'] as const;

export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const DEFAULT_ACTIVITY_TYPE: ActivityType = 'road';

export const RUN_DISTANCE_OPTIONS = [
  '5км',
  '10км',
  '15км',
  '21,1км',
  '30км',
  '42,2км',
  '50км',
  '100км',
] as const;

export const RUN_PACE_OPTIONS = [
  '4:00/км',
  '4:30/км',
  '5:00/км',
  '5:30/км',
  '6:00/км',
  '6:30/км',
  '7:00/км',
  '7:30/км',
  '8:00/км',
] as const;

export const HIKING_DISTANCE_OPTIONS = [
  '5км',
  '10км',
  '15км',
  '20км',
  '30км',
  '40км',
  '50км',
  '100км',
] as const;

export const HIKING_SPEED_OPTIONS = [
  '2км/ч',
  '2,5км/ч',
  '3км/ч',
  '3,5км/ч',
  '4км/ч',
  '4,5км/ч',
  '5км/ч',
  '6км/ч',
] as const;

export const POLL_OPTIONS = ['Участвую!', 'Не участвую!', 'Ищу возможность!'] as const;

export const ANNOUNCEMENT_STATUSES = [
  'published',
  'finished',
  'cancelled',
  'deleted',
] as const;

export const COMMUNITY_MEMBER_ROLES = ['owner', 'moderator'] as const;
