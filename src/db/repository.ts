import { getDb } from './index.js';
import type { ScrapedPost } from '../scrape/types.js';

export interface PostRow {
  id: number;
  url: string;
  fb_post_id: string | null;
  group_id: string | null;
  author_name: string | null;
  author_url: string | null;
  text: string;
  timestamp: string | null;
  reactions_text: string | null;
  scraped_at: string;
  created_at: string;
  updated_at: string;
}

export interface MediaRow {
  id: number;
  post_id: number;
  type: 'image' | 'video';
  url: string;
  local_path: string | null;
}

export interface CommentRow {
  id: number;
  post_id: number;
  author_name: string | null;
  author_url: string | null;
  text: string;
  timestamp: string | null;
  position: number;
}

export interface FullPost extends PostRow {
  media: MediaRow[];
  comments: CommentRow[];
}

/**
 * Insert or update a post keyed by its URL, replacing its media and comments.
 * Returns the post's database id.
 */
export function upsertPost(post: ScrapedPost): number {
  const db = getDb();

  const tx = db.transaction((p: ScrapedPost): number => {
    const upsert = db.prepare(`
      INSERT INTO posts (url, fb_post_id, group_id, author_name, author_url, text, timestamp, reactions_text, scraped_at, updated_at)
      VALUES (@url, @fbPostId, @groupId, @authorName, @authorUrl, @text, @timestamp, @reactionsText, @scrapedAt, datetime('now'))
      ON CONFLICT(url) DO UPDATE SET
        fb_post_id = excluded.fb_post_id,
        group_id = excluded.group_id,
        author_name = excluded.author_name,
        author_url = excluded.author_url,
        text = excluded.text,
        timestamp = excluded.timestamp,
        reactions_text = excluded.reactions_text,
        scraped_at = excluded.scraped_at,
        updated_at = datetime('now')
    `);
    upsert.run({
      url: p.url,
      fbPostId: p.fbPostId,
      groupId: p.groupId,
      authorName: p.authorName,
      authorUrl: p.authorUrl,
      text: p.text,
      timestamp: p.timestamp,
      reactionsText: p.reactionsText,
      scrapedAt: p.scrapedAt,
    });

    const row = db.prepare('SELECT id FROM posts WHERE url = ?').get(p.url) as { id: number };
    const postId = row.id;

    // Replace child rows so re-scraping a URL stays idempotent.
    db.prepare('DELETE FROM media WHERE post_id = ?').run(postId);
    db.prepare('DELETE FROM comments WHERE post_id = ?').run(postId);

    const insMedia = db.prepare(
      'INSERT INTO media (post_id, type, url, local_path) VALUES (?, ?, ?, ?)',
    );
    for (const m of p.media) insMedia.run(postId, m.type, m.url, m.localPath ?? null);

    const insComment = db.prepare(
      'INSERT INTO comments (post_id, author_name, author_url, text, timestamp, position) VALUES (?, ?, ?, ?, ?, ?)',
    );
    p.comments.forEach((c, i) =>
      insComment.run(postId, c.authorName, c.authorUrl, c.text, c.timestamp, i),
    );

    return postId;
  });

  return tx(post);
}

export function getPostById(id: number): FullPost | null {
  const db = getDb();
  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(id) as PostRow | undefined;
  if (!post) return null;
  return hydrate(post);
}

export function getPostByUrl(url: string): FullPost | null {
  const db = getDb();
  const post = db.prepare('SELECT * FROM posts WHERE url = ?').get(url) as PostRow | undefined;
  if (!post) return null;
  return hydrate(post);
}

export function listPosts(limit = 20, offset = 0): { total: number; posts: FullPost[] } {
  const db = getDb();
  const total = (db.prepare('SELECT COUNT(*) AS n FROM posts').get() as { n: number }).n;
  const rows = db
    .prepare('SELECT * FROM posts ORDER BY scraped_at DESC LIMIT ? OFFSET ?')
    .all(limit, offset) as PostRow[];
  return { total, posts: rows.map(hydrate) };
}

function hydrate(post: PostRow): FullPost {
  const db = getDb();
  const media = db
    .prepare('SELECT * FROM media WHERE post_id = ? ORDER BY id')
    .all(post.id) as MediaRow[];
  const comments = db
    .prepare('SELECT * FROM comments WHERE post_id = ? ORDER BY position')
    .all(post.id) as CommentRow[];
  return { ...post, media, comments };
}
