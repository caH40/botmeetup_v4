import {
  ACTIVITY_TYPES,
  DEFAULT_ACTIVITY_TYPE,
  DISTANCE_OPTIONS,
  HIKING_DISTANCE_OPTIONS,
  HIKING_SPEED_OPTIONS,
  RUN_DISTANCE_OPTIONS,
  RUN_PACE_OPTIONS,
  SPEED_OPTIONS,
  type ActivityType,
} from '../config/constants.js';

export function isActivityType(value: unknown): value is ActivityType {
  return (
    typeof value === 'string' &&
    (ACTIVITY_TYPES as readonly string[]).includes(value)
  );
}

export function normalizeActivityType(value: unknown): ActivityType {
  return isActivityType(value) ? value : DEFAULT_ACTIVITY_TYPE;
}

export type ActivityOptionGroup = 'cycling' | 'run' | 'hiking';

export function getActivityOptionGroup(type: ActivityType): ActivityOptionGroup {
  if (type === 'run') {
    return 'run';
  }

  if (type === 'hiking') {
    return 'hiking';
  }

  return 'cycling';
}

export function getActivityDistanceOptions(type: ActivityType) {
  if (type === 'run') {
    return RUN_DISTANCE_OPTIONS;
  }

  if (type === 'hiking') {
    return HIKING_DISTANCE_OPTIONS;
  }

  return DISTANCE_OPTIONS;
}

export function getActivitySpeedOptions(type: ActivityType) {
  if (type === 'run') {
    return RUN_PACE_OPTIONS;
  }

  if (type === 'hiking') {
    return HIKING_SPEED_OPTIONS;
  }

  return SPEED_OPTIONS;
}

type CommunityActivityTypes = {
  activityTypes?: unknown;
};

export function getCommunityActivityTypes(
  community: CommunityActivityTypes | null | undefined
): ActivityType[] {
  if (!community || !Array.isArray(community.activityTypes)) {
    return [...ACTIVITY_TYPES];
  }

  const selected = new Set(community.activityTypes.filter(isActivityType));

  if (!selected.size) {
    return [...ACTIVITY_TYPES];
  }

  return ACTIVITY_TYPES.filter((type) => selected.has(type));
}
