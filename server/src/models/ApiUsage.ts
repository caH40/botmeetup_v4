import { Schema, model, type InferSchemaType } from 'mongoose';

const apiUsageSchema = new Schema(
  {
    service: { type: String, required: true },
    day: { type: String, required: true },
    count: { type: Number, default: 0 },
  },
  { timestamps: true }
);

apiUsageSchema.index({ service: 1, day: 1 }, { unique: true });

export type ApiUsage = InferSchemaType<typeof apiUsageSchema>;

export const ApiUsageModel = model('ApiUsage', apiUsageSchema);
