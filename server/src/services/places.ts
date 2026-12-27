import { PlaceModel } from '../models/Place.js';
import { makeCoordKey } from '../utils/coords.js';

export type UpsertPlaceInput = {
  name: string;
  description?: string | null;
  text?: string | null;
  lat: number;
  lon: number;
  createdByTelegramId: number;
};

export async function upsertPlace(input: UpsertPlaceInput) {
  const coordKey = makeCoordKey(input.lat, input.lon);

  const place = await PlaceModel.findOneAndUpdate(
    { coordKey },
    {
      $set: {
        name: input.name,
        description: input.description ?? null,
        text: input.text ?? null,
        coords: { lat: input.lat, lon: input.lon },
      },
      $setOnInsert: {
        coordKey,
        createdByTelegramId: input.createdByTelegramId,
      },
    },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  ).lean();

  if (!place) {
    throw new Error('Не удалось сохранить место');
  }

  return place;
}
