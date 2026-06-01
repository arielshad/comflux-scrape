import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { logger } from '../logger.js';
import type { ScrapedMedia } from '../scrape/types.js';

/**
 * Download each media item into `MEDIA_DIR/<postId>/` and set `localPath`.
 * Mutates the items in place. Facebook image CDN URLs are signed but publicly
 * fetchable; videos served via blob/MSE are skipped earlier and direct video
 * URLs are attempted here. Failures are logged, not thrown.
 */
export async function downloadMedia(items: ScrapedMedia[], postId: string): Promise<void> {
  const dir = path.join(config.mediaDir, sanitize(postId));
  fs.mkdirSync(dir, { recursive: true });

  await Promise.all(
    items.map(async (item) => {
      try {
        const res = await fetch(item.url, {
          headers: { 'user-agent': 'Mozilla/5.0', accept: '*/*' },
        });
        if (!res.ok) {
          logger.warn({ url: item.url, status: res.status }, 'Media download failed');
          return;
        }
        const buf = Buffer.from(await res.arrayBuffer());
        const ext = pickExtension(item, res.headers.get('content-type'));
        const name = `${item.type}-${hash(item.url)}${ext}`;
        const filePath = path.join(dir, name);
        await fs.promises.writeFile(filePath, buf);
        item.localPath = filePath;
      } catch (err) {
        logger.warn({ url: item.url, err: (err as Error).message }, 'Media download error');
      }
    }),
  );
}

function pickExtension(item: ScrapedMedia, contentType: string | null): string {
  const fromUrl = path.extname(new URL(item.url).pathname).split('?')[0];
  if (fromUrl && fromUrl.length <= 5) return fromUrl;
  if (contentType?.includes('jpeg')) return '.jpg';
  if (contentType?.includes('png')) return '.png';
  if (contentType?.includes('webp')) return '.webp';
  if (contentType?.includes('mp4')) return '.mp4';
  return item.type === 'video' ? '.mp4' : '.jpg';
}

const hash = (s: string) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 16);
const sanitize = (s: string) => s.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'post';
