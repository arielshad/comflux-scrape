import type { Page } from 'playwright-core';
import { browserManager } from '../browser/camoufox.js';
import { SessionExpiredError } from '../browser/session.js';
import { config } from '../config.js';
import { logger } from '../logger.js';
import { downloadMedia } from '../media/download.js';
import type { ScrapedMedia, ScrapedPost } from './types.js';
import { isFacebookUrl, normalizeFbUrl, parseFbUrl } from './url.js';

/** Shape returned from the in-page DOM extraction (browser context). */
interface RawExtract {
  authorName: string | null;
  authorUrl: string | null;
  text: string;
  timestamp: string | null;
  reactionsText: string | null;
  images: string[];
  videos: string[];
  comments: { authorName: string | null; authorUrl: string | null; text: string; timestamp: string | null }[];
}

export async function scrapeFacebookPost(rawUrl: string): Promise<ScrapedPost> {
  if (!isFacebookUrl(rawUrl)) {
    throw new Error(`Not a facebook.com URL: ${rawUrl}`);
  }
  const url = normalizeFbUrl(rawUrl);
  const { fbPostId, groupId } = parseFbUrl(url);

  const context = await browserManager.newContext();
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(config.pageTimeoutMs);

    logger.info({ url }, 'Navigating to Facebook post');
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: config.pageTimeoutMs });

    await assertLoggedIn(page);

    // Wait for the post to render, then a short settle for lazy content.
    await page
      .waitForSelector('div[role="article"]', { timeout: config.pageTimeoutMs })
      .catch(() => logger.warn('No article element appeared; extracting whatever is present'));
    await dismissDialogs(page);
    await page.waitForTimeout(config.settleMs);

    const raw = await extract(page);

    const media: ScrapedMedia[] = [
      ...raw.images.map((u) => ({ type: 'image' as const, url: u })),
      ...raw.videos.map((u) => ({ type: 'video' as const, url: u })),
    ];

    if (config.downloadMedia && media.length) {
      await downloadMedia(media, fbPostId ?? 'post');
    }

    return {
      url,
      fbPostId,
      groupId,
      authorName: raw.authorName,
      authorUrl: raw.authorUrl,
      text: raw.text,
      timestamp: raw.timestamp,
      reactionsText: raw.reactionsText,
      media,
      comments: raw.comments,
      scrapedAt: new Date().toISOString(),
    };
  } finally {
    await context.close().catch(() => undefined);
  }
}

/** Throw SessionExpiredError if Facebook is showing a login wall. */
async function assertLoggedIn(page: Page): Promise<void> {
  const url = page.url();
  if (/\/login|login\.php|checkpoint/.test(url)) throw new SessionExpiredError();

  const hasLoginForm =
    (await page.locator('input[name="email"], input#email').count()) > 0 &&
    (await page.locator('input[name="pass"], input#pass').count()) > 0;
  if (hasLoginForm) throw new SessionExpiredError();
}

/** Best-effort close of the "log in / sign up" and cookie dialogs that block content. */
async function dismissDialogs(page: Page): Promise<void> {
  for (const name of [/close/i, /not now/i, /decline optional/i, /allow all/i]) {
    const btn = page.getByRole('button', { name }).first();
    if (await btn.count().then((c) => c > 0).catch(() => false)) {
      await btn.click({ timeout: 1500 }).catch(() => undefined);
    }
  }
}

/**
 * Runs in the browser. Facebook ships obfuscated class names, so this leans on
 * semantic roles (`role="article"`), `dir="auto"` text blocks, and CDN URL
 * patterns. Expect to revisit these heuristics when Facebook changes its DOM.
 */
function extract(page: Page): Promise<RawExtract> {
  return page.evaluate(() => {
    const text = (el: Element | null | undefined) => (el?.textContent ?? '').trim();
    const isContentImage = (img: HTMLImageElement) =>
      /scontent|fbcdn/.test(img.currentSrc || img.src) && (img.naturalWidth || img.width) >= 130;

    const articles = Array.from(document.querySelectorAll('div[role="article"]'));
    const isComment = (a: Element) => /^comment by/i.test(a.getAttribute('aria-label') || '');

    const postEl = articles.find((a) => !isComment(a)) ?? document.body;
    const commentEls = articles.filter(isComment);

    // --- Author ---
    let authorName: string | null = null;
    let authorUrl: string | null = null;
    const authorLink =
      postEl.querySelector('h2 a[href], h3 a[href], h4 a[href]') ??
      postEl.querySelector('a[role="link"][href*="/user/"], a[role="link"][href*="facebook.com"]');
    if (authorLink) {
      authorName = text(authorLink) || null;
      authorUrl = (authorLink as HTMLAnchorElement).href || null;
    }

    // --- Body text ---
    let body =
      postEl.querySelector('[data-ad-comet-preview="message"]') ??
      postEl.querySelector('[data-ad-preview="message"]');
    let postText = '';
    if (body) {
      postText = (body as HTMLElement).innerText.trim();
    } else {
      // Fallback: join dir="auto" blocks, skipping the author header line.
      const blocks = Array.from(postEl.querySelectorAll('div[dir="auto"]'))
        .map((b) => (b as HTMLElement).innerText.trim())
        .filter((t) => t && t !== authorName);
      postText = [...new Set(blocks)].slice(0, 6).join('\n').trim();
    }

    // --- Timestamp (best effort) ---
    const timeEl =
      postEl.querySelector('abbr') ??
      postEl.querySelector('a[href*="/posts/"] span, a[href*="/permalink/"] span');
    const timestamp =
      timeEl?.getAttribute('aria-label') || timeEl?.getAttribute('title') || text(timeEl) || null;

    // --- Reactions (best effort) ---
    const reactionEl = postEl.querySelector('[aria-label*="reaction" i], [aria-label*="like" i]');
    const reactionsText = reactionEl?.getAttribute('aria-label') || null;

    // --- Media ---
    const images = Array.from(postEl.querySelectorAll('img'))
      .filter((img) => isContentImage(img as HTMLImageElement))
      .map((img) => (img as HTMLImageElement).currentSrc || (img as HTMLImageElement).src);
    const videos = Array.from(postEl.querySelectorAll('video'))
      .map((v) => (v as HTMLVideoElement).currentSrc || (v as HTMLVideoElement).src)
      .filter((s) => s && !s.startsWith('blob:'));

    // --- Comments (visible only) ---
    const comments = commentEls.map((c) => {
      const label = c.getAttribute('aria-label') || '';
      const nameFromLabel = label.replace(/^comment by\s*/i, '').trim() || null;
      const link = c.querySelector('a[role="link"][href]') as HTMLAnchorElement | null;
      const bodyBlocks = Array.from(c.querySelectorAll('div[dir="auto"]'))
        .map((b) => (b as HTMLElement).innerText.trim())
        .filter((t) => t && t !== nameFromLabel);
      const ts = c.querySelector('abbr')?.getAttribute('aria-label') || null;
      return {
        authorName: nameFromLabel ?? (link ? link.textContent?.trim() ?? null : null),
        authorUrl: link?.href ?? null,
        text: [...new Set(bodyBlocks)].join('\n').trim(),
        timestamp: ts,
      };
    });

    return {
      authorName,
      authorUrl,
      text: postText,
      timestamp,
      reactionsText,
      images: [...new Set(images)],
      videos: [...new Set(videos)],
      comments,
    };
  });
}
