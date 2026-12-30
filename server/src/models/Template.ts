import { Schema, model, type InferSchemaType } from 'mongoose';

import {
  ACTIVITY_TYPES,
  DEFAULT_ACTIVITY_TYPE,
} from '../config/constants.js';

const templateSchema = new Schema(
  {
    telegramUserId: { type: Number, required: true, index: true },
    activityType: {
      type: String,
      enum: ACTIVITY_TYPES,
      default: DEFAULT_ACTIVITY_TYPE,
    },
    time: { type: String, default: null },
    distance: { type: String, default: null },
    speed: { type: String, default: null },
    description: { type: String, default: null },
    photoFileId: { type: String, default: null },
    startPlaceId: { type: Schema.Types.ObjectId, ref: 'Place', default: null },
    weatherPlaceId: { type: Schema.Types.ObjectId, ref: 'Place', default: null },
  },
  { timestamps: true }
);

export type Template = InferSchemaType<typeof templateSchema>;

export const TemplateModel = model('Template', templateSchema);
