import { Schema, model, type InferSchemaType } from 'mongoose';

const trackSchema = new Schema(
  {
    token: { type: String, required: true, unique: true, index: true },
    fileName: { type: String, default: 'track.gpx' },
    gpx: { type: Buffer, required: true },
    image: { type: Buffer, required: true },
    points: { type: [[Number]], default: [] },
    distanceM: { type: Number, default: 0 },
    elevationGainM: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export type Track = InferSchemaType<typeof trackSchema>;

export const TrackModel = model('Track', trackSchema);
