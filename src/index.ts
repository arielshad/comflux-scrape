import { config } from './config.js';
import { logger } from './logger.js';
import { buildServer } from './api/server.js';
import { browserManager } from './browser/camoufox.js';
import { getDb, closeDb } from './db/index.js';
import { sessionExists } from './browser/session.js';

async function main() {
  getDb(); // open + migrate up front so a bad DB path fails fast

  if (!sessionExists()) {
    logger.warn('No saved Facebook session found. Run `npm run login` before scraping.');
  }

  const app = buildServer();
  await app.listen({ port: config.port, host: config.host });
  logger.info(`comflux-scrape API listening on http://${config.host}:${config.port}`);

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Shutting down');
    await app.close().catch(() => undefined);
    await browserManager.close();
    closeDb();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.error(err, 'Fatal startup error');
  process.exit(1);
});
