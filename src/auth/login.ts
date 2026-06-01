import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { Camoufox } from 'camoufox-js';
import type { Browser } from 'playwright-core';
import { config } from '../config.js';
import { logger } from '../logger.js';
import { saveSession } from '../browser/session.js';

/**
 * One-time interactive login. Opens a visible Camoufox window at facebook.com,
 * you sign in by hand (handles 2FA / checkpoints / captchas), then press Enter
 * here to persist the session for all future headless scrapes.
 */
async function main() {
  logger.info('Opening Facebook in a visible browser window for manual login...');

  const browser = (await Camoufox({
    headless: false, // always headed for manual login
    locale: [config.locale],
    humanize: true,
  })) as unknown as Browser;

  const context = await browser.newContext({
    locale: config.locale,
    timezoneId: config.timezone,
  });
  const page = await context.newPage();
  await page.goto('https://www.facebook.com/', { waitUntil: 'domcontentloaded' });

  const rl = readline.createInterface({ input, output });
  await rl.question(
    '\n>>> Log in to Facebook in the opened window.\n' +
      '>>> When you can see your home feed, come back here and press Enter to save the session... ',
  );
  rl.close();

  await saveSession(context);
  logger.info({ path: config.sessionPath }, 'Session saved');

  await browser.close();
  logger.info('Done. You can now run the service with `npm run dev` / `npm start`.');
}

main().catch((err) => {
  logger.error(err, 'Login failed');
  process.exit(1);
});
