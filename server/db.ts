import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { appConfig } from './config.js';

let memoryServer: MongoMemoryServer | null = null;

export async function connectDatabase(): Promise<string> {
  const configuredUri = appConfig.mongodbUri;

  if (configuredUri) {
    try {
      await mongoose.connect(configuredUri, {
        serverSelectionTimeoutMS: 5000,
      });
      console.log('[DB] Terhubung ke MongoDB eksternal.');
      return configuredUri;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!appConfig.allowInMemoryDb) {
        throw new Error(
          `Gagal terhubung ke MONGODB_URI di mode produksi (${msg}). Server dihentikan untuk mencegah hilangnya data. Periksa layanan MongoDB dan konfigurasi .env.`
        );
      }
      console.warn('[DB] Gagal terhubung ke MONGODB_URI, beralih ke MongoDB lokal otomatis:', msg);
    }
  } else if (!appConfig.allowInMemoryDb) {
    throw new Error(
      'MONGODB_URI wajib dikonfigurasi di mode produksi. Set MONGODB_URI pada file .env (atau set ALLOW_IN_MEMORY_DB=true hanya untuk uji coba sementara).'
    );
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

export function getDatabaseStatus(): { readyState: number; label: 'connected' | 'connecting' | 'disconnecting' | 'disconnected' } {
  const map: Record<number, 'connected' | 'connecting' | 'disconnecting' | 'disconnected'> = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  return {
    readyState: mongoose.connection.readyState,
    label: map[mongoose.connection.readyState] || 'disconnected',
  };
}
