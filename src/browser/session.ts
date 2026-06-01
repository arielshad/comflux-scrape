import fs from 'node:fs';
import path from 'node:path';
import type { BrowserContext } from 'playwright-core';
import { config } from '../config.js';

/** Whether a saved Facebook session exists on disk. */
export function sessionExists(): boolean {
  return fs.existsSync(config.sessionPath);
}

/** Persist the current context's cookies + localStorage to disk. */
export async function saveSession(context: BrowserContext): Promise<void> {
  fs.mkdirSync(path.dirname(config.sessionPath), { recursive: true });
  await context.storageState({ path: config.sessionPath });
}

/**
 * Returns the storageState option for `browser.newContext()`, or undefined
 * if no session has been saved yet.
 */
export function storageStateOption(): { storageState: string } | Record<string, never> {
  return sessionExists() ? { storageState: config.sessionPath } : {};
}

/** Raised when Facebook shows a logged-out / login-wall state. */
export class SessionExpiredError extends Error {
  constructor(message = 'Facebook session is missing or expired. Run `npm run login` again.') {
    super(message);
    this.name = 'SessionExpiredError';
  }
}
