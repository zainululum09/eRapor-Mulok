import type { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { appConfig } from '../config.js';

export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-XSS-Protection', '0');
  if (appConfig.isProduction) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

interface RateBucket {
  count: number;
  resetAt: number;
}

export function createLoginRateLimiter(opts: { windowMs?: number; maxAttempts?: number } = {}) {
  const windowMs = opts.windowMs ?? 15 * 60 * 1000;
  const maxAttempts = opts.maxAttempts ?? 25;
  const buckets = new Map<string, RateBucket>();

  // Periodic cleanup to keep memory bounded
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }, Math.min(windowMs, 5 * 60 * 1000));
  if (typeof timer.unref === 'function') timer.unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const key = String(req.ip || req.socket.remoteAddress || 'unknown');
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    if (existing.count >= maxAttempts) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Terlalu banyak percobaan login. Silakan tunggu sekitar ${Math.ceil(retryAfterSec / 60)} menit lalu coba lagi.`,
      });
      return;
    }

    existing.count += 1;
    next();
  };
}

export function apiErrorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) return;

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ error: 'Ukuran file melebihi batas maksimal yang diizinkan.' });
      return;
    }
    if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
      res.status(400).json({ error: 'Jumlah atau nama field file unggahan tidak sesuai.' });
      return;
    }
    res.status(400).json({ error: 'Gagal memproses file unggahan.' });
    return;
  }

  const status =
    err && typeof err === 'object' && 'status' in err && Number.isFinite(Number((err as { status?: unknown }).status))
      ? Number((err as { status?: unknown }).status)
      : err && typeof err === 'object' && 'statusCode' in err && Number.isFinite(Number((err as { statusCode?: unknown }).statusCode))
      ? Number((err as { statusCode?: unknown }).statusCode)
      : 500;

  if (status >= 500) {
    console.error('[API ERROR]', err);
  }

  const rawMsg = err instanceof Error ? err.message : 'Terjadi kesalahan internal pada server.';
  const message = status >= 500 && appConfig.isProduction ? 'Terjadi kesalahan internal pada server.' : rawMsg;
  res.status(status).json({ error: message });
}
