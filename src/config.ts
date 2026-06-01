import 'dotenv/config';
import path from 'node:path';

const root = process.cwd();
const abs = (p: string) => (path.isAbsolute(p) ? p : path.join(root, p));

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
}

function int(value: string | undefined, fallback: number): number {
  const n = value ? Number.parseInt(value, 10) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

// HEADLESS accepts true | false | "virtual" (Xvfb).
function headless(value: string | undefined): boolean | 'virtual' {
  if (value === 'virtual') return 'virtual';
  return bool(value, true);
}

export const config = {
  port: int(process.env.PORT, 3000),
  host: process.env.HOST ?? '127.0.0.1',
  apiKey: process.env.API_KEY?.trim() || null,

  headless: headless(process.env.HEADLESS),
  locale: process.env.LOCALE ?? 'en-US',
  timezone: process.env.TIMEZONE ?? 'UTC',
  pageTimeoutMs: int(process.env.PAGE_TIMEOUT_MS, 45_000),
  settleMs: int(process.env.SETTLE_MS, 2500),

  dataDir: abs(process.env.DATA_DIR ?? 'data'),
  sessionPath: abs(process.env.SESSION_PATH ?? 'data/session.json'),
  dbPath: abs(process.env.DB_PATH ?? 'data/app.db'),
  mediaDir: abs(process.env.MEDIA_DIR ?? 'data/media'),

  downloadMedia: bool(process.env.DOWNLOAD_MEDIA, true),
} as const;

export type Config = typeof config;
