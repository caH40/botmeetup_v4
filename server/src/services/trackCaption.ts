import { getDictionary } from '../i18n/index.js';

export type TrackCaptionStats = {
  distanceM: number;
  elevationGainM: number;
  avgGrade?: number | null;
  maxGrade?: number | null;
  lowestElevM?: number | null;
  highestElevM?: number | null;
};

const labels = getDictionary().bot.rideon.trackCaption;
const distanceFormatter = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 1,
});
const integerFormatter = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 0,
});
const avgGradeFormatter = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 2,
});
const maxGradeFormatter = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 1,
});

function formatDistance(distanceM: number): string {
  const km = Number((distanceM / 1000).toFixed(1));

  return `${distanceFormatter.format(km)} км`;
}

function formatElevationGain(value: number): string {
  const rounded = Math.round(value);

  return `${rounded > 0 ? '+' : ''}${integerFormatter.format(rounded)} м`;
}

export function buildTrackPhotoCaption(stats: TrackCaptionStats): string {
  const lines = [
    `<b>${labels.title}</b>`,
    `<b>${labels.distance}:</b> ${formatDistance(stats.distanceM)}`,
  ];
  const hasElevation =
    stats.lowestElevM !== null &&
    stats.lowestElevM !== undefined &&
    stats.highestElevM !== null &&
    stats.highestElevM !== undefined;

  if (hasElevation || stats.elevationGainM > 0) {
    lines.push(
      `<b>${labels.elevationGain}:</b> ${formatElevationGain(stats.elevationGainM)}`
    );
  }

  if (stats.avgGrade !== null && stats.avgGrade !== undefined) {
    lines.push(
      `<b>${labels.avgGrade}:</b> ${avgGradeFormatter.format(stats.avgGrade)} %`
    );
  }

  if (stats.maxGrade !== null && stats.maxGrade !== undefined) {
    lines.push(
      `<b>${labels.maxGrade}:</b> ${maxGradeFormatter.format(stats.maxGrade)} %`
    );
  }

  if (stats.lowestElevM !== null && stats.lowestElevM !== undefined) {
    lines.push(
      `<b>${labels.lowestElevation}:</b> ${integerFormatter.format(stats.lowestElevM)} м`
    );
  }

  if (stats.highestElevM !== null && stats.highestElevM !== undefined) {
    lines.push(
      `<b>${labels.highestElevation}:</b> ${integerFormatter.format(stats.highestElevM)} м`
    );
  }

  lines.push('', labels.attribution);

  return lines.join('\n');
}
