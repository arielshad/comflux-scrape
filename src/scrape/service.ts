import PQueue from 'p-queue';
import { logger } from '../logger.js';
import { getPostById, upsertPost, type FullPost } from '../db/repository.js';
import { scrapeFacebookPost } from './facebook.js';

// One scrape at a time: Facebook is rate-sensitive and the browser is shared.
const queue = new PQueue({ concurrency: 1 });

export interface QueueStats {
  size: number;
  pending: number;
}

export function queueStats(): QueueStats {
  return { size: queue.size, pending: queue.pending };
}

/** Scrape a Facebook post URL and persist it. Returns the stored record. */
export async function scrapeAndStore(url: string): Promise<FullPost> {
  return queue.add(
    async () => {
      const started = Date.now();
      const post = await scrapeFacebookPost(url);
      const id = upsertPost(post);
      logger.info(
        { url, id, media: post.media.length, comments: post.comments.length, ms: Date.now() - started },
        'Scraped and stored',
      );
      const stored = getPostById(id);
      if (!stored) throw new Error('Post vanished after insert');
      return stored;
    },
    { throwOnTimeout: true },
  ) as Promise<FullPost>;
}
