import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

let memoryServer: MongoMemoryServer | null = null;

export async function connectDatabase(): Promise<string> {
  const configuredUri = process.env.MONGODB_URI?.trim();

  if (configuredUri) {
    try {
      await mongoose.connect(configuredUri, {
        serverSelectionTimeoutMS: 4000,
      });
      console.log('[DB] Terhubung ke MongoDB eksternal.');
      return configuredUri;
    } catch (err) {
      console.warn(
        '[DB] Gagal terhubung ke MONGODB_URI, beralih ke MongoDB lokal otomatis:',
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  memoryServer = await MongoMemoryServer.create();
  const memUri = memoryServer.getUri();
  await mongoose.connect(memUri);
  console.log('[DB] Terhubung ke MongoDB lokal (in-memory) untuk sesi aktif.');
  return memUri;
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}
