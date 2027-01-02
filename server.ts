import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { appConfig } from './server/config.js';
import { connectDatabase, disconnectDatabase } from './server/db.js';
import { seedInitialData } from './server/seed.js';
import { createApiRouter } from './server/routes.js';
import { UPLOADS_DIR, cleanupOldTempPdfs, ensureDirectories } from './server/pdf.js';
import { Setting } from './server/models.js';
import { apiErrorHandler, securityHeaders } from './server/middleware/security.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  ensureDirectories();
  await connectDatabase();
  await seedInitialData();

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(express.json({ limit: '25mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Serve uploaded school logos, kop, and signatures safely
  app.use('/uploads', express.static(UPLOADS_DIR));

  // Mount API routes & safe JSON error handler
  app.use('/api', createApiRouter());
  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: 'Endpoint API tidak ditemukan. Jika menjalankan mode produksi, pastikan sudah menjalankan "npm run build" lalu restart server.',
    });
  });
  app.use('/api', apiErrorHandler);

  // Periodic temp_pdf cleanup (default every 5 mins for files older than temp_cleanup_minutes)
  const cleanupTimer = setInterval(async () => {
    try {
      const settings = await Setting.findOne();
      const mins = settings?.temp_cleanup_minutes || 30;
      const deleted = await cleanupOldTempPdfs(mins);
      if (deleted > 0) {
        console.log(`[CLEANUP] Menghapus ${deleted} file PDF sementara (> ${mins} menit).`);
      }
    } catch {
      // Ignore transient cleanup error
    }
  }, 5 * 60 * 1000);

  if (appConfig.isProduction) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const PORT = appConfig.port;
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[SERVER] e-Rapor STS & Mulok berjalan di http://0.0.0.0:${PORT} (${appConfig.nodeEnv})`);
  });

  const shutdown = async () => {
    clearInterval(cleanupTimer);
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('[FATAL] Gagal menjalankan server:', err);
  process.exit(1);
});
