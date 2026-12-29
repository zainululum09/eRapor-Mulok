import crypto from 'crypto';

const isProduction = process.env.NODE_ENV === 'production';
const configuredJwtSecret = process.env.JWT_SECRET?.trim() || '';

if (isProduction && !configuredJwtSecret) {
  console.warn(
    '[CONFIG] PERINGATAN: JWT_SECRET belum diatur di environment produksi. Aplikasi menggunakan kunci sementara di memori sehingga seluruh sesi login akan berakhir saat server restart. Set JWT_SECRET di file .env.'
  );
}

const RUNTIME_JWT_FALLBACK = crypto.randomBytes(32).toString('hex');

function parseBoolEnv(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw.trim() === '') return fallback;
  const v = raw.trim().toLowerCase();
  if (['true', '1', 'yes', 'on'].includes(v)) return true;
  if (['false', '0', 'no', 'off'].includes(v)) return false;
  return fallback;
}

export const appConfig = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction,
  port: Number(process.env.PORT || 3000),
  mongodbUri: process.env.MONGODB_URI?.trim() || '',
  allowInMemoryDb: parseBoolEnv(process.env.ALLOW_IN_MEMORY_DB, !isProduction),
  jwtSecret: configuredJwtSecret || RUNTIME_JWT_FALLBACK,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN?.trim() || '12h',
  defaultUserPassword: process.env.DEFAULT_USER_PASSWORD?.trim() || 'erapor123',
  puppeteerExecutablePath: process.env.PUPPETEER_EXECUTABLE_PATH?.trim() || '',
  seedDemoData: parseBoolEnv(process.env.SEED_DEMO_DATA, !isProduction),
  defaultSchoolName: process.env.DEFAULT_SCHOOL_NAME?.trim() || 'Sekolah',
  defaultSchoolNpsn: process.env.DEFAULT_SCHOOL_NPSN?.trim() || '',
  defaultSchoolAddress: process.env.DEFAULT_SCHOOL_ADDRESS?.trim() || '',
  defaultSchoolAkreditasi: process.env.DEFAULT_SCHOOL_AKREDITASI?.trim() || '',
  defaultSchoolKontak: process.env.DEFAULT_SCHOOL_KONTAK?.trim() || '',
  defaultSchoolEmail: process.env.DEFAULT_SCHOOL_EMAIL?.trim() || '',
};
