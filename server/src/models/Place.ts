import { Schema, model, type InferSchemaType } from 'mongoose';

const placeSchema = new Schema(
  {
    name: { type: String, required: true },
    description: { type: String, default: null },
    text: { type: String, default: null },
    coords: {
      lat: { type: Number, required: true },
      lon: { type: Number, required: true },
    },
    coordKey: { type: String, required: true, unique: true },
    createdByTelegramId: { type: Number, default: null },
  },
  { timestamps: true }
);

export type Place = InferSchemaType<typeof placeSchema>;

export const PlaceModel = model('Place', placeSchema);
