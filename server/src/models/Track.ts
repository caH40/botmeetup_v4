import { Schema, model, type InferSchemaType } from 'mongoose';

const trackSchema = new Schema(
  {
    token: { type: String, required: true, unique: true, index: true },
    fileName: { type: String, default: 'track.gpx' },
    gpxKey: { type: String, required: true },
    imageKey: { type: String, required: true },
    points: { type: [[Number]], default: [] },
    distanceM: { type: Number, default: 0 },
    elevationGainM: { type: Number, default: 0 },
    avgGrade: { type: Number, default: null },
    maxGrade: { type: Number, default: null },
    lowestElevM: { type: Number, default: null },
    highestElevM: { type: Number, default: null },
  },
  { timestamps: true }
);

export type Track = InferSchemaType<typeof trackSchema>;

export const TrackModel = model('Track', trackSchema);
