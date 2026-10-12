import mongoose from 'mongoose';
import { env } from './env';

export const connectDB = async (): Promise<void> => {
  mongoose.connection.on('connected', () => console.log('✅ MongoDB connected'));
  mongoose.connection.on('error', (err) => console.error('❌ MongoDB connection error:', err));
  mongoose.connection.on('disconnected', () => console.warn('⚠️  MongoDB disconnected'));

  await mongoose.connect(env.MONGODB_URI, {
    maxPoolSize: 10,    // allow up to 10 concurrent DB operations without queuing
    minPoolSize: 2,     // keep 2 connections warm — avoids cold-open latency after idle
    socketTimeoutMS: 45000,
    serverSelectionTimeoutMS: 10000,
  });
};
