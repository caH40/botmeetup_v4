import { Schema, model, type InferSchemaType } from 'mongoose';

const weatherForecastSchema = new Schema(
  {
    placeId: { type: Schema.Types.ObjectId, ref: 'Place', required: true },
    date: { type: String, required: true },
    timezone: { type: String, required: true },
    fetchedAt: { type: Date, required: true, default: () => new Date() },
    expiresAt: { type: Date, required: true },
    tempDay: { type: Number, default: null },
    tempMin: { type: Number, default: null },
    tempMax: { type: Number, default: null },
    feelsLikeDay: { type: Number, default: null },
    humidity: { type: Number, default: null },
    pressure: { type: Number, default: null },
    windSpeed: { type: Number, default: null },
    windGust: { type: Number, default: null },
    windDeg: { type: Number, default: null },
    clouds: { type: Number, default: null },
    pop: { type: Number, default: null },
    uvi: { type: Number, default: null },
    weatherId: { type: Number, default: null },
    weatherMain: { type: String, default: null },
    weatherDescription: { type: String, default: null },
    weatherIcon: { type: String, default: null },
    api: { type: String, default: 'onecall-4' },
  },
  { timestamps: true }
);

weatherForecastSchema.index({ placeId: 1, date: 1 }, { unique: true });
weatherForecastSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type WeatherForecast = InferSchemaType<typeof weatherForecastSchema>;

export const WeatherForecastModel = model('WeatherForecast', weatherForecastSchema);
