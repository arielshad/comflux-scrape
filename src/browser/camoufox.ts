import { Camoufox } from 'camoufox-js';
import type { Browser, BrowserContext } from 'playwright-core';
import { config } from '../config.js';
import { logger } from '../logger.js';
import { storageStateOption } from './session.js';

/**
 * Owns a single long-lived Camoufox (stealth Firefox) browser process.
 * Each scrape runs in a fresh context created from the saved session, so jobs
 * stay isolated while the expensive browser launch is paid only once.
 */
export class BrowserManager {
  private browser: Browser | null = null;
  private launching: Promise<Browser> | null = null;

  async launch(headless: boolean | 'virtual' = config.headless): Promise<Browser> {
    if (this.browser?.isConnected()) return this.browser;
    if (this.launching) return this.launching;

    this.launching = (async () => {
      logger.info({ headless }, 'Launching Camoufox');
      // camoufox-js types `headless` as boolean in the main variant; 'virtual'
      // (Xvfb) is valid at runtime, so cast the options at the call site.
      const options = {
        headless,
        locale: [config.locale],
        humanize: true,
      } as unknown as Parameters<typeof Camoufox>[0];
      // camoufox-js returns a Playwright Browser with a stealth-hardened Firefox.
      const browser = (await Camoufox(options)) as unknown as Browser;
      browser.on('disconnected', () => {
        logger.warn('Camoufox browser disconnected');
        this.browser = null;
      });
      this.browser = browser;
      return browser;
    })();

    try {
      return await this.launching;
    } finally {
      this.launching = null;
    }
  }

  /** New isolated context seeded with the saved Facebook session (if any). */
  async newContext(): Promise<BrowserContext> {
    const browser = await this.launch();
    return browser.newContext({
      locale: config.locale,
      timezoneId: config.timezone,
      ...storageStateOption(),
    });
  }

  async close(): Promise<void> {
    await this.browser?.close().catch(() => undefined);
    this.browser = null;
  }
}

export const browserManager = new BrowserManager();
