/** Database schema, embedded so it ships with the compiled `dist/` build. */
export const SCHEMA_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS posts (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  url            TEXT NOT NULL UNIQUE,
  fb_post_id     TEXT,
  group_id       TEXT,
  author_name    TEXT,
  author_url     TEXT,
  text           TEXT NOT NULL DEFAULT '',
  timestamp      TEXT,
  reactions_text TEXT,
  scraped_at     TEXT NOT NULL,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS media (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id    INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  type       TEXT NOT NULL CHECK (type IN ('image', 'video')),
  url        TEXT NOT NULL,
  local_path TEXT
);

CREATE TABLE IF NOT EXISTS comments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id     INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  author_name TEXT,
  author_url  TEXT,
  text        TEXT NOT NULL DEFAULT '',
  timestamp   TEXT,
  position    INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_media_post ON media(post_id);
CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id);
`;
