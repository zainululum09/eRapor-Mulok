import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverEntry = path.resolve(__dirname, '..', 'server.js');

if (!fs.existsSync(serverEntry)) {
  console.error('[START] File server.js belum ditemukan. Jalankan "npm run build" terlebih dahulu.');
  process.exit(1);
}

process.env.NODE_ENV = process.env.NODE_ENV || 'production';

await import(pathToFileURL(serverEntry).href);
