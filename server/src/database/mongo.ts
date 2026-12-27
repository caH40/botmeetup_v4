import mongoose from 'mongoose';

import { env } from '../config/env.js';

export async function connectMongo(): Promise<typeof mongoose> {
  mongoose.set('strictQuery', true);

  return mongoose.connect(env.MONGODB);
}
