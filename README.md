# comflux-scrape

On-demand **Facebook post scraper** built on [Camoufox](https://camoufox.com/)
(a stealth-hardened Firefox) driven from TypeScript via Playwright. You log in
once in a visible browser; the service then runs **headless**, reusing that
session to read a post you POST to it — capturing the **author, text, images,
videos, and visible comments** — saving everything to a local **SQLite**
database and exposing it over an **HTTP API**.

> ⚠️ **Heads up.** Scraping Facebook is against Facebook's Terms of Service, and
> Facebook deliberately obfuscates its markup and deploys anti-bot measures. This
> tool is intended for reading content **your own account already has access to**,
> for personal use. The DOM extraction is **best-effort** and will need occasional
> selector maintenance in `src/scrape/facebook.ts` when Facebook changes its layout.

## How it works

```
POST /scrape { url }
      │
      ▼
  scrape queue (1 at a time)
      │
      ▼
  Camoufox (headless) ── reuses data/session.json ──▶ facebook.com/<post>
      │ extract author/text/media/comments
      ▼
  download media → data/media/        upsert → data/app.db (SQLite)
      │
      ▼
  returns the stored record (JSON)  ◀── also GET /posts, GET /posts/:id
```

## Setup

```bash
npm install
npm run fetch-browser   # downloads the Camoufox browser binary
cp .env.example .env    # then edit as needed
```

## 1. Log in once

```bash
npm run login
```

A real Firefox window opens at facebook.com. Sign in (2FA/checkpoints are fine),
wait until you see your feed, then return to the terminal and press **Enter**.
Your session is saved to `data/session.json` and reused on every headless run.

## 2. Run the service

```bash
npm run dev      # watch mode (tsx)
# or
npm run build && npm start
```

## API

| Method | Path          | Description                                                        |
| ------ | ------------- | ----------------------------------------------------------------- |
| `GET`  | `/health`     | Status, whether a session is present, queue depth.                |
| `POST` | `/scrape`     | Body `{ "url": "https://www.facebook.com/groups/.../permalink/..." }`. Scrapes, stores, returns the record. |
| `GET`  | `/posts`      | List stored posts. `?limit=&offset=` or `?url=<exact>`.           |
| `GET`  | `/posts/:id`  | One stored post by database id, with media + comments.            |

If `API_KEY` is set in `.env`, send it as the `x-api-key` header on every request
(except `/health`).

### Example

```bash
curl -X POST http://127.0.0.1:3000/scrape \
  -H 'content-type: application/json' \
  -d '{"url":"https://www.facebook.com/groups/aisrael/permalink/2895945307420294/"}'
```

Response (shape):

```jsonc
{
  "id": 1,
  "url": "...",
  "fb_post_id": "2895945307420294",
  "group_id": "aisrael",
  "author_name": "...",
  "text": "...",
  "media":   [{ "type": "image", "url": "...", "local_path": "data/media/.../image-....jpg" }],
  "comments":[{ "author_name": "...", "text": "...", "timestamp": "..." }]
}
```

## Configuration (`.env`)

See [`.env.example`](./.env.example). Key options: `HEADLESS` (`true` / `false` /
`virtual` for Xvfb on Linux servers), `LOCALE`, `TIMEZONE`, `DOWNLOAD_MEDIA`,
`PORT`, `API_KEY`, and the `data/` storage paths.

## Notes & limitations

- **Comments**: only those visible on initial render are captured (no
  expand/scroll), per design.
- **Videos**: Facebook serves most videos via `blob:`/MSE streams that can't be
  fetched directly — those are skipped for download; direct video URLs are
  attempted. Images download reliably.
- **Session expiry**: if Facebook shows a login wall, `/scrape` returns `401`;
  re-run `npm run login`.
- **Database**: SQLite by default (`data/app.db`). The repository layer is small
  and isolated, so swapping to Postgres later is straightforward.
- `data/` (session, database, downloaded media) is git-ignored — never commit it.
```
