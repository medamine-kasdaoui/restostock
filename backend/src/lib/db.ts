/**
 * Connexion MongoDB unique, partagee entre toutes les routes.
 * Le cache est pose sur `globalThis` : Next.js recompila les modules a chaque
 * fichier change en developpement, et chaque reconnexion creerait un nouveau
 * pool de connexions (erreur "MongoExpiredSessionError" ou ports epuises).
 */
import mongoose from 'mongoose';
import { loadEnv } from './env';

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

const globalWithMongoose = global as unknown as { _mongoose?: MongooseCache };
const cache: MongooseCache = globalWithMongoose._mongoose ?? { conn: null, promise: null };
globalWithMongoose._mongoose = cache;

export async function connectDb(): Promise<typeof mongoose> {
  if (cache.conn) return cache.conn;
  if (!cache.promise) {
    // Replica set requis : les transactions multi-documents levent une erreur
    // claire sur un serveur isole.
    cache.promise = mongoose.connect(loadEnv().mongo.uri, {
      bufferCommands: false,
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5000,
    }).catch((error) => {
      cache.promise = null;
      cache.conn = null;
      throw error;
    });
  }
  cache.conn = await cache.promise;
  return cache.conn;
}
