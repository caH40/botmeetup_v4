import {
  ACTIVITY_TYPES,
  DEFAULT_ACTIVITY_TYPE,
  DISTANCE_OPTIONS,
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

export function getActivityDistanceOptions(type: ActivityType) {
  return type === 'run' ? RUN_DISTANCE_OPTIONS : DISTANCE_OPTIONS;
}

export function getActivitySpeedOptions(type: ActivityType) {
  return type === 'run' ? RUN_PACE_OPTIONS : SPEED_OPTIONS;
}
